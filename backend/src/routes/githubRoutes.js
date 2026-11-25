import express from 'express'
import { getRepository } from '../controllers/repositoryController.js'
import codeAnalysisRoutes from './codeAnalysisRoutes.js'
import riskReportsRoutes from './riskReportsRoutes.js'
import { requireAuth } from '../middleware/auth.js'
import { githubRateLimit } from '../middleware/rateLimiters.js'

const router = express.Router()

router.get('/:owner/:repo', requireAuth, githubRateLimit, getRepository)
router.use('/', codeAnalysisRoutes)
router.use('/', riskReportsRoutes)

export default router
