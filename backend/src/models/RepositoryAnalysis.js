import mongoose from 'mongoose'

const repositoryAnalysisSchema = new mongoose.Schema(
  {
    repositoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    commitSha: {
      type: String,
      required: true,
    },
    defaultBranch: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['complete'],
      required: true,
    },
    analyzedAt: {
      type: Date,
      required: true,
    },
    riskScores: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    results: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
  },
  { timestamps: true },
)

repositoryAnalysisSchema.index(
  { repositoryId: 1, commitSha: 1 },
  { unique: true },
)

export default mongoose.model('RepositoryAnalysis', repositoryAnalysisSchema)
