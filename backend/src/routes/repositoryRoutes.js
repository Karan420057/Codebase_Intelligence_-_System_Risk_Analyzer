import express from 'express'
import { getRepository, listRepositories } from '../controllers/repositoryController.js'
import { requireAuth } from '../middleware/auth.js'
import { githubRateLimit } from '../middleware/rateLimiters.js'

const router = express.Router()

router.get('/', requireAuth, listRepositories)
router.get('/:owner/:repo', requireAuth, githubRateLimit, getRepository)

export default router
