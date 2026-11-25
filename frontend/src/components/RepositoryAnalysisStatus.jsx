import { useEffect, useRef, useState } from 'react'
import { apiRequest } from '../lib/api'

export default function RepositoryAnalysisStatus({ owner, repo }) {
  const [analysis, setAnalysis] = useState(null)
  const [error, setError] = useState('')
  const observedRunning = useRef(false)

  useEffect(() => {
    let active = true
    let interval
    const repositoryPath = `/api/code-analysis/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`

    async function readJob() {
      try {
        let result = await apiRequest(`${repositoryPath}/analysis/job`)
        if (result.analysis.status === 'idle') {
          result = await apiRequest(`${repositoryPath}/analysis/status`)
        }
        if (active) {
          const currentAnalysis = result.analysis
          setAnalysis(currentAnalysis)
          if (currentAnalysis.status === 'running') observedRunning.current = true
          if (
            currentAnalysis.status === 'ready'
            && observedRunning.current
            && currentAnalysis.analysisId
          ) {
            const reloadKey = `repository-analysis:${owner}/${repo}`
            if (sessionStorage.getItem(reloadKey) !== currentAnalysis.analysisId) {
              sessionStorage.setItem(reloadKey, currentAnalysis.analysisId)
              window.location.reload()
              return
            }
          }
          if (currentAnalysis.status !== 'running' && interval) {
            window.clearInterval(interval)
            interval = undefined
          }
        }
      } catch (requestError) {
        if (active) setError(requestError.message || 'Unable to check repository analysis status.')
      }
    }

    apiRequest(`${repositoryPath}/analysis/status`)
      .then(({ analysis: result }) => {
        if (!active) return
        setAnalysis(result)
        if (result.status === 'running') {
          observedRunning.current = true
          interval = window.setInterval(readJob, 5000)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to validate the repository commit.')
      })

    return () => {
      active = false
      if (interval) window.clearInterval(interval)
    }
  }, [owner, repo])

  if (error) {
    return (
      <p className="mx-4 mt-4 rounded-lg border border-destructive/40 bg-card p-3 text-sm text-destructive sm:mx-8" role="alert">
        {error} Existing saved analysis, if available, has been kept.
      </p>
    )
  }
  if (!analysis) return null
  if (analysis.status === 'ready') {
    return analysis.metadataRefreshError ? (
      <p className="mx-4 mt-4 rounded-lg border bg-card p-3 text-sm text-muted-foreground sm:mx-8" role="status">
        Saved analysis is current. {analysis.metadataRefreshError}
      </p>
    ) : null
  }

  const message = analysis.status === 'failed'
    ? `Reanalysis failed: ${analysis.error || 'Analysis failed.'} ${analysis.analyzedCommitSha ? 'Previous successful results remain available.' : 'No successful analysis is available yet.'}`
    : 'Repository analysis is running in the background. The last successful results remain available until the new analysis completes.'

  return (
    <p className={`mx-4 mt-4 rounded-lg border bg-card p-3 text-sm sm:mx-8 ${analysis.status === 'failed' ? 'border-destructive/40 text-destructive' : 'text-muted-foreground'}`} role="status" aria-live="polite">
      {message}
    </p>
  )
}
