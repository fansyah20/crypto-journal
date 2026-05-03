const prisma = require('../utils/prisma')

// ─── HELPER: cek limit journal untuk user free ────────────────
const checkJournalLimit = async (userId) => {
  // Cek apakah user punya subscription aktif
  const subscription = await prisma.userSubscription.findFirst({
    where: { userId, status: 'active', endDate: { gt: new Date() } },
    include: { plan: true },
  })

  // Kalau tidak ada subscription aktif = user free
  const isFreePlan = !subscription

  if (isFreePlan) {
    const count = await prisma.journal.count({ where: { userId } })
    if (count >= 5) {
      throw {
        status: 403,
        message: 'Batas jurnal untuk paket Free adalah 5. Upgrade ke Pro untuk jurnal unlimited.',
      }
    }
  }

  return { isFreePlan, plan: subscription?.plan || null }
}

// ─── HELPER: cek visibility sesuai plan ───────────────────────
const checkVisibilityAccess = (visibility, plan) => {
  // Free user hanya bisa private
  if (!plan && visibility !== 'private') {
    throw {
      status: 403,
      message: 'Paket Free hanya bisa membuat jurnal Private. Upgrade untuk akses Public & Members Only.',
    }
  }

  // Pro user tidak bisa members_only
  if (plan?.slug === 'pro' && visibility === 'members_only') {
    throw {
      status: 403,
      message: 'Visibilitas Members Only hanya tersedia di paket Elite.',
    }
  }
}

// ═══════════════════════════════════════════════════════════════
//  CREATE JOURNAL
// ═══════════════════════════════════════════════════════════════
const createJournal = async (userId, data) => {
  const { title, content, visibility = 'private', tags = [], isPinned = false } = data

  // Cek limit & plan
  const { plan } = await checkJournalLimit(userId)

  // Cek visibility sesuai plan
  checkVisibilityAccess(visibility, plan)

  const journal = await prisma.journal.create({
    data: {
      userId,
      title,
      content,
      visibility,
      isPinned,
      tags,
      publishedAt: visibility !== 'private' ? new Date() : null,
    },
    include: {
      user: { select: { id: true, username: true, avatarUrl: true } },
      trades: true,
      _count: { select: { likes: true, comments: true } },
    },
  })

  return journal
}

// ═══════════════════════════════════════════════════════════════
//  GET ALL JOURNALS (milik user sendiri)
// ═══════════════════════════════════════════════════════════════
const getMyJournals = async (userId, query) => {
  const {
    page = 1,
    limit = 10,
    visibility,
    search,
    tag,
    sortBy = 'created_at',
    order = 'desc',
    isPinned,
  } = query

  const skip = (Number(page) - 1) * Number(limit)

  // Build filter dinamis
  const where = { userId }

  if (visibility) where.visibility = visibility
  if (isPinned !== undefined) where.isPinned = isPinned === 'true'
  if (tag) where.tags = { path: '$', array_contains: tag }

  // Full text search di title dan content
  if (search) {
    where.OR = [
      { title:   { contains: search } },
      { content: { contains: search } },
    ]
  }

  // Map sortBy ke field Prisma
  const orderByMap = {
    created_at: { createdAt: order },
    updated_at: { updatedAt: order },
    title:      { title: order },
    view_count: { viewCount: order },
  }
  const orderBy = orderByMap[sortBy] || { createdAt: 'desc' }

  const [journals, total] = await Promise.all([
    prisma.journal.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: [
        { isPinned: 'desc' }, // pinned selalu di atas
        orderBy,
      ],
      include: {
        user:   { select: { id: true, username: true, avatarUrl: true } },
        trades: { select: { id: true, coinSymbol: true, tradeType: true, pnlAmount: true, pnlPercent: true, status: true } },
        _count: { select: { likes: true, comments: true } },
      },
    }),
    prisma.journal.count({ where }),
  ])

  return {
    journals,
    meta: {
      total,
      page:       Number(page),
      limit:      Number(limit),
      totalPages: Math.ceil(total / Number(limit)),
    },
  }
}

// ═══════════════════════════════════════════════════════════════
//  GET PUBLIC FEED (jurnal public + members_only untuk member)
// ═══════════════════════════════════════════════════════════════
const getPublicFeed = async (viewerUserId, query) => {
  const { page = 1, limit = 10, search, tag, coinSymbol } = query
  const skip = (Number(page) - 1) * Number(limit)

  // Cek apakah viewer adalah member aktif
  let isMember = false
  if (viewerUserId) {
    const sub = await prisma.userSubscription.findFirst({
      where: { userId: viewerUserId, status: 'active', endDate: { gt: new Date() } },
    })
    isMember = !!sub
  }

  // Tentukan visibility yang bisa dilihat
  const visibilityFilter = isMember
    ? { in: ['public', 'members_only'] }
    : { equals: 'public' }

  const where = { visibility: visibilityFilter }
  if (search) {
    where.OR = [
      { title:   { contains: search } },
      { content: { contains: search } },
    ]
  }
  if (tag) where.tags = { path: '$', array_contains: tag }
  if (coinSymbol) {
    where.trades = { some: { coinSymbol: { equals: coinSymbol.toUpperCase() } } }
  }

  const [journals, total] = await Promise.all([
    prisma.journal.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { publishedAt: 'desc' },
      include: {
        user:   { select: { id: true, username: true, avatarUrl: true } },
        trades: { select: { id: true, coinSymbol: true, tradeType: true, pnlPercent: true, status: true } },
        _count: { select: { likes: true, comments: true } },
      },
    }),
    prisma.journal.count({ where }),
  ])

  return {
    journals,
    meta: {
      total,
      page:       Number(page),
      limit:      Number(limit),
      totalPages: Math.ceil(total / Number(limit)),
      isMember,
    },
  }
}

// ═══════════════════════════════════════════════════════════════
//  GET JOURNAL BY ID
// ═══════════════════════════════════════════════════════════════
const getJournalById = async (journalId, viewerUserId) => {
  const journal = await prisma.journal.findUnique({
    where: { id: journalId },
    include: {
      user:    { select: { id: true, username: true, avatarUrl: true } },
      trades:  true,
      _count:  { select: { likes: true, comments: true } },
    },
  })

  if (!journal) throw { status: 404, message: 'Jurnal tidak ditemukan.' }

  const isOwner = journal.userId === viewerUserId

  // Kalau bukan owner, cek akses visibility
  if (!isOwner) {
    if (journal.visibility === 'private') {
      throw { status: 403, message: 'Jurnal ini bersifat private.' }
    }

    if (journal.visibility === 'members_only') {
      if (!viewerUserId) throw { status: 401, message: 'Login diperlukan untuk melihat jurnal ini.' }

      const sub = await prisma.userSubscription.findFirst({
        where: { userId: viewerUserId, status: 'active', endDate: { gt: new Date() } },
      })
      if (!sub) throw { status: 403, message: 'Jurnal ini hanya untuk member aktif.' }
    }

    // Tambah view count kalau bukan owner
    await prisma.journal.update({
      where: { id: journalId },
      data:  { viewCount: { increment: 1 } },
    })
  }

  // Cek apakah viewer sudah like jurnal ini
  let isLiked = false
  if (viewerUserId) {
    const like = await prisma.journalLike.findUnique({
      where: { journalId_userId: { journalId, userId: viewerUserId } },
    })
    isLiked = !!like
  }

  return { ...journal, isLiked, isOwner }
}

// ═══════════════════════════════════════════════════════════════
//  UPDATE JOURNAL
// ═══════════════════════════════════════════════════════════════
const updateJournal = async (journalId, userId, data) => {
  // Pastikan journal milik user ini
  const journal = await prisma.journal.findUnique({ where: { id: journalId } })
  if (!journal)              throw { status: 404, message: 'Jurnal tidak ditemukan.' }
  if (journal.userId !== userId) throw { status: 403, message: 'Akses ditolak. Bukan jurnal kamu.' }

  const { title, content, visibility, tags, isPinned } = data

  // Kalau visibility diubah, cek akses plan
  if (visibility && visibility !== journal.visibility) {
    const sub = await prisma.userSubscription.findFirst({
      where: { userId, status: 'active', endDate: { gt: new Date() } },
      include: { plan: true },
    })
    checkVisibilityAccess(visibility, sub?.plan || null)
  }

  const updated = await prisma.journal.update({
    where: { id: journalId },
    data: {
      ...(title      !== undefined && { title }),
      ...(content    !== undefined && { content }),
      ...(visibility !== undefined && { visibility }),
      ...(tags       !== undefined && { tags }),
      ...(isPinned   !== undefined && { isPinned }),
      // Update publishedAt kalau visibility berubah dari private ke public
      ...(visibility && visibility !== 'private' && !journal.publishedAt && { publishedAt: new Date() }),
    },
    include: {
      user:   { select: { id: true, username: true, avatarUrl: true } },
      trades: true,
      _count: { select: { likes: true, comments: true } },
    },
  })

  return updated
}

// ═══════════════════════════════════════════════════════════════
//  DELETE JOURNAL
// ═══════════════════════════════════════════════════════════════
const deleteJournal = async (journalId, userId) => {
  const journal = await prisma.journal.findUnique({ where: { id: journalId } })
  if (!journal)                  throw { status: 404, message: 'Jurnal tidak ditemukan.' }
  if (journal.userId !== userId) throw { status: 403, message: 'Akses ditolak. Bukan jurnal kamu.' }

  // Cascade delete otomatis hapus trades, comments, likes juga (sudah diset di schema)
  await prisma.journal.delete({ where: { id: journalId } })
  return { deleted: true, journalId }
}

// ═══════════════════════════════════════════════════════════════
//  PIN / UNPIN JOURNAL
// ═══════════════════════════════════════════════════════════════
const togglePin = async (journalId, userId) => {
  const journal = await prisma.journal.findUnique({ where: { id: journalId } })
  if (!journal)                  throw { status: 404, message: 'Jurnal tidak ditemukan.' }
  if (journal.userId !== userId) throw { status: 403, message: 'Akses ditolak.' }

  const updated = await prisma.journal.update({
    where: { id: journalId },
    data:  { isPinned: !journal.isPinned },
    select: { id: true, isPinned: true },
  })

  return updated
}

// ═══════════════════════════════════════════════════════════════
//  LIKE / UNLIKE JOURNAL
// ═══════════════════════════════════════════════════════════════
const toggleLike = async (journalId, userId) => {
  const journal = await prisma.journal.findUnique({ where: { id: journalId } })
  if (!journal) throw { status: 404, message: 'Jurnal tidak ditemukan.' }
  if (journal.userId === userId) throw { status: 400, message: 'Tidak bisa like jurnal sendiri.' }

  // Cek apakah sudah like
  const existing = await prisma.journalLike.findUnique({
    where: { journalId_userId: { journalId, userId } },
  })

  if (existing) {
    // Unlike
    await prisma.journalLike.delete({ where: { journalId_userId: { journalId, userId } } })
    const count = await prisma.journalLike.count({ where: { journalId } })
    return { liked: false, likeCount: count }
  } else {
    // Like + kirim notifikasi ke pemilik jurnal
    await prisma.$transaction([
      prisma.journalLike.create({ data: { journalId, userId } }),
      prisma.notification.create({
        data: {
          userId:  journal.userId,
          type:    'journal_liked',
          title:   'Jurnal kamu disukai! ❤️',
          message: `Seseorang menyukai jurnal "${journal.title}".`,
          data:    { journalId, journalTitle: journal.title },
        },
      }),
    ])
    const count = await prisma.journalLike.count({ where: { journalId } })
    return { liked: true, likeCount: count }
  }
}

// ═══════════════════════════════════════════════════════════════
//  GET COMMENTS
// ═══════════════════════════════════════════════════════════════
const getComments = async (journalId, query) => {
  const { page = 1, limit = 20 } = query
  const skip = (Number(page) - 1) * Number(limit)

  const journal = await prisma.journal.findUnique({ where: { id: journalId } })
  if (!journal) throw { status: 404, message: 'Jurnal tidak ditemukan.' }

  const [comments, total] = await Promise.all([
    prisma.journalComment.findMany({
      where:   { journalId, parentId: null }, // hanya top-level comment
      skip,
      take:    Number(limit),
      orderBy: { createdAt: 'asc' },
      include: {
        user:    { select: { id: true, username: true, avatarUrl: true } },
        replies: {
          include: { user: { select: { id: true, username: true, avatarUrl: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
    prisma.journalComment.count({ where: { journalId, parentId: null } }),
  ])

  return { comments, meta: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) } }
}

// ═══════════════════════════════════════════════════════════════
//  ADD COMMENT
// ═══════════════════════════════════════════════════════════════
const addComment = async (journalId, userId, content, parentId = null) => {
  const journal = await prisma.journal.findUnique({ where: { id: journalId } })
  if (!journal) throw { status: 404, message: 'Jurnal tidak ditemukan.' }

  // Validasi parentId kalau ada (reply)
  if (parentId) {
    const parent = await prisma.journalComment.findUnique({ where: { id: parentId } })
    if (!parent || parent.journalId !== journalId) {
      throw { status: 400, message: 'Parent comment tidak valid.' }
    }
  }

  const [comment] = await prisma.$transaction([
    prisma.journalComment.create({
      data: { journalId, userId, content, parentId },
      include: { user: { select: { id: true, username: true, avatarUrl: true } } },
    }),
    // Notifikasi ke pemilik jurnal (kalau bukan komentar sendiri)
    ...(journal.userId !== userId ? [prisma.notification.create({
      data: {
        userId:  journal.userId,
        type:    'journal_commented',
        title:   'Komentar baru di jurnal kamu 💬',
        message: `Seseorang berkomentar di "${journal.title}".`,
        data:    { journalId, journalTitle: journal.title },
      },
    })] : []),
  ])

  return comment
}

// ═══════════════════════════════════════════════════════════════
//  DELETE COMMENT
// ═══════════════════════════════════════════════════════════════
const deleteComment = async (commentId, userId) => {
  const comment = await prisma.journalComment.findUnique({
    where: { id: commentId },
    include: { journal: { select: { userId: true } } },
  })
  if (!comment) throw { status: 404, message: 'Komentar tidak ditemukan.' }

  // Boleh hapus kalau: pemilik komentar ATAU pemilik jurnal
  const canDelete = comment.userId === userId || comment.journal.userId === userId
  if (!canDelete) throw { status: 403, message: 'Akses ditolak.' }

  await prisma.journalComment.delete({ where: { id: commentId } })
  return { deleted: true }
}

module.exports = {
  createJournal, getMyJournals, getPublicFeed, getJournalById,
  updateJournal, deleteJournal, togglePin, toggleLike,
  getComments, addComment, deleteComment,
}
