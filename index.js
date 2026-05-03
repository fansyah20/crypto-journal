require('dotenv').config()
const app    = require('./src/app')
const prisma = require('./src/utils/prisma')
const { initCronJobs } = require('./src/services/cron.service')

const PORT = process.env.PORT || 5000

const start = async () => {
  try {
    console.log('\n🔌 Connecting to database...')
    await prisma.$connect()
    await prisma.$queryRaw`SELECT 1`
    console.log('✅ Database connected successfully')

    // Init cron jobs
    initCronJobs()

    app.listen(PORT, () => {
      console.log(`\n🚀 CryptoJournal API running`)
      console.log(`   Local:    http://localhost:${PORT}`)
      console.log(`   API:      http://localhost:${PORT}/api/v1`)
      console.log(`   Health:   http://localhost:${PORT}/api/v1/health\n`)
    })
  } catch (err) {
    console.error('\n❌ Gagal start server:', err.message)
    await prisma.$disconnect()
    process.exit(1)
  }
}

start()

const shutdown = async (signal) => {
  console.log(`\n${signal} received. Shutting down gracefully...`)
  await prisma.$disconnect()
  process.exit(0)
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT',  () => shutdown('SIGINT'))
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason)
})
