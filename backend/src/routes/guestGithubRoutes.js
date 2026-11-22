import express from 'express'
import { analyzeGuestRepository } from '../controllers/guestGithubController.js'
import { guestGithubRateLimit } from '../middleware/rateLimiters.js'

const router = express.Router()

router.get('/:owner/:repo/analysis', guestGithubRateLimit, analyzeGuestRepository)

export default router