import express from 'express'
import {
  getRepositoryDependencyRiskScore,
  getRepositoryDeveloperConcentrationRisk,
  getRepositoryFileSizeAnalysis,
  getRepositoryFileSizeResource,
  getRepositoryBugHistory,
  getRepositoryBugHistoryResource,
} from '../controllers/githubController.js'
import { requireAuth } from '../middleware/auth.js'
import { githubRateLimit } from '../middleware/rateLimiters.js'

const router = express.Router()

router.get('/:owner/:repo/dependency-risk', requireAuth, githubRateLimit, getRepositoryDependencyRiskScore)
router.get('/:owner/:repo/developer-concentration/risk', requireAuth, githubRateLimit, getRepositoryDeveloperConcentrationRisk)
router.get('/:owner/:repo/file-size', requireAuth, githubRateLimit, getRepositoryFileSizeAnalysis)
router.get('/:owner/:repo/file-size/:resource', requireAuth, githubRateLimit, getRepositoryFileSizeResource)
router.get('/:owner/:repo/bug-history', requireAuth, githubRateLimit, getRepositoryBugHistory)
router.get('/:owner/:repo/bug-history/:resource', requireAuth, githubRateLimit, getRepositoryBugHistoryResource)

export default router
