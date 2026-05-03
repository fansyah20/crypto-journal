const router = require('express').Router()

router.use('/auth',       require('./auth.routes'))
router.use('/membership', require('./membership.routes'))
router.use('/journals',   require('./journal.routes'))
router.use('/trades',     require('./trade.routes'))
router.use('/social',     require('./social.routes'))
router.use('/watchlists', require('./watchlist.routes'))
router.use('/analytics',  require('./analytics.routes'))
router.use('/advanced',   require('./advanced.routes'))

router.get('/health', (req, res) => res.json({
  success:   true,
  message:   'CryptoJournal API is running ✅',
  version:   'v1',
  endpoints: [
    '/auth', '/membership', '/journals', '/trades',
    '/social', '/watchlists', '/analytics', '/advanced',
  ],
  timestamp: new Date().toISOString(),
}))

module.exports = router
