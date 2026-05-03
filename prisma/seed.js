const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  // Seed membership plans
  const plans = [
    {
      name: 'Free',
      slug: 'free',
      description: 'Untuk trader pemula yang baru mulai journaling',
      priceMonthly: 0,
      priceYearly: 0,
      sortOrder: 0,
      features: [
        { key: 'max_journals', label: 'Maks jurnal', value: 5, type: 'limit' },
        { key: 'visibility', label: 'Visibilitas jurnal', value: 'Private only', type: 'text' },
        { key: 'trade_tracking', label: 'Trade tracking', value: true, type: 'bool' },
        { key: 'community_access', label: 'Akses komunitas', value: false, type: 'bool' },
        { key: 'ai_analysis', label: 'Analisis AI', value: false, type: 'bool' },
        { key: 'export_pdf', label: 'Export PDF', value: false, type: 'bool' },
        { key: 'watchlist_limit', label: 'Maks watchlist', value: 1, type: 'limit' },
      ],
    },
    {
      name: 'Pro',
      slug: 'pro',
      description: 'Untuk trader aktif yang butuh fitur lengkap',
      priceMonthly: 99000,
      priceYearly: 950000,
      sortOrder: 1,
      features: [
        { key: 'max_journals', label: 'Maks jurnal', value: -1, type: 'limit' },
        { key: 'visibility', label: 'Visibilitas jurnal', value: 'Public + Private', type: 'text' },
        { key: 'trade_tracking', label: 'Trade tracking', value: true, type: 'bool' },
        { key: 'community_access', label: 'Akses komunitas', value: true, type: 'bool' },
        { key: 'ai_analysis', label: 'Analisis AI', value: false, type: 'bool' },
        { key: 'export_pdf', label: 'Export PDF', value: true, type: 'bool' },
        { key: 'watchlist_limit', label: 'Maks watchlist', value: 10, type: 'limit' },
      ],
    },
    {
      name: 'Elite',
      slug: 'elite',
      description: 'Untuk professional trader dengan AI analysis',
      priceMonthly: 199000,
      priceYearly: 1800000,
      sortOrder: 2,
      features: [
        { key: 'max_journals', label: 'Maks jurnal', value: -1, type: 'limit' },
        { key: 'visibility', label: 'Visibilitas jurnal', value: 'Public + Private + Members', type: 'text' },
        { key: 'trade_tracking', label: 'Trade tracking', value: true, type: 'bool' },
        { key: 'community_access', label: 'Akses komunitas', value: true, type: 'bool' },
        { key: 'ai_analysis', label: 'Analisis AI', value: true, type: 'bool' },
        { key: 'export_pdf', label: 'Export PDF', value: true, type: 'bool' },
        { key: 'watchlist_limit', label: 'Maks watchlist', value: -1, type: 'limit' },
        { key: 'priority_support', label: 'Priority support', value: true, type: 'bool' },
      ],
    },
  ]

  for (const plan of plans) {
    await prisma.membershipPlan.upsert({
      where: { slug: plan.slug },
      update: plan,
      create: plan,
    })
    console.log(`✅ Plan seeded: ${plan.name}`)
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
