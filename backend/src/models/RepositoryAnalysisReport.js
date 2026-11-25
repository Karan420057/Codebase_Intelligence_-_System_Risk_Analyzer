import mongoose from 'mongoose'

const repositoryAnalysisReportSchema = new mongoose.Schema(
  {
    analysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RepositoryAnalysis',
      required: true,
      index: true,
    },
    reportType: {
      type: String,
      required: true,
    },
    cacheKey: {
      type: String,
      required: true,
    },
    result: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
  },
  { timestamps: true },
)

repositoryAnalysisReportSchema.index(
  { analysisId: 1, reportType: 1, cacheKey: 1 },
  { unique: true },
)

export default mongoose.model('RepositoryAnalysisReport', repositoryAnalysisReportSchema)
