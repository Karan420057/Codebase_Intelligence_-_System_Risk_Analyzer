import express from 'express'
import {
  getCommits,
  getFile,
  getRepository,
  getRepositoryDependencyAnalysis,
  getRepositoryDependencyAnalysisDetail,
  getRepositoryDependencyAnalysisResource,
  getRepositoryDependencyRiskScore,
  getRepositoryComplexity,
  getRepositoryChurn,
  getRepositoryFileChurn,
  getRepositoryDeveloperConcentration,
  getRepositoryDeveloperConcentrationRisk,
  getRepositoryFileSizeAnalysis,
  getRepositoryFileSizeResource,
  getRepositoryBugHistory,
  getRepositoryBugHistoryResource,
} from '../controllers/githubController.js'
import { requireAuth } from '../middleware/auth.js'
import { githubRateLimit } from '../middleware/rateLimiters.js'

const router = express.Router()

router.get('/:owner/:repo/commits', requireAuth, githubRateLimit, getCommits)
router.get('/:owner/:repo/file', requireAuth, githubRateLimit, getFile)
router.get('/:owner/:repo', requireAuth, githubRateLimit, getRepository)
router.get('/:owner/:repo/analysis', requireAuth, githubRateLimit, getRepositoryDependencyAnalysis)
router.get('/:owner/:repo/dependency-risk', requireAuth, githubRateLimit, getRepositoryDependencyRiskScore)
router.get('/:owner/:repo/dependency-analysis', requireAuth, githubRateLimit, getRepositoryDependencyAnalysisDetail)
router.get('/:owner/:repo/dependency-analysis/:resource', requireAuth, githubRateLimit, getRepositoryDependencyAnalysisResource)
router.get('/:owner/:repo/complexity', requireAuth, githubRateLimit, getRepositoryComplexity)
router.get('/:owner/:repo/churn', requireAuth, githubRateLimit, getRepositoryChurn)
router.get('/:owner/:repo/churn/file', requireAuth, githubRateLimit, getRepositoryFileChurn)
router.get('/:owner/:repo/developer-concentration', requireAuth, githubRateLimit, getRepositoryDeveloperConcentration)
router.get('/:owner/:repo/developer-concentration/risk', requireAuth, githubRateLimit, getRepositoryDeveloperConcentrationRisk)
router.get('/:owner/:repo/file-size', requireAuth, githubRateLimit, getRepositoryFileSizeAnalysis)
router.get('/:owner/:repo/file-size/:resource', requireAuth, githubRateLimit, getRepositoryFileSizeResource)
router.get('/:owner/:repo/bug-history', requireAuth, githubRateLimit, getRepositoryBugHistory)
router.get('/:owner/:repo/bug-history/:resource', requireAuth, githubRateLimit, getRepositoryBugHistoryResource)
export default router
