import fs from 'node:fs'
import path from 'node:path'
import { buildSummaryJob, type SummaryJobInput } from '../shared/summaryJob.ts'
import type { SummaryJob } from '../shared/types.ts'

export function summaryJobsDirectory(appData: string): string {
  return path.join(appData, 'Windows Private Player', 'summary-jobs')
}

export function writeSummaryJob(directory: string, input: SummaryJobInput): SummaryJob {
  const job = buildSummaryJob(input)
  if (!path.isAbsolute(job.videoPath)) {
    throw new Error('video path must be absolute')
  }
  const root = path.resolve(directory)
  fs.mkdirSync(root, { recursive: true })
  const finalPath = path.join(root, `${job.id}.json`)
  const tempPath = path.join(root, `.${job.id}.json.tmp`)
  if (path.resolve(path.dirname(finalPath)) !== root) {
    throw new Error('refusing to write outside the jobs folder')
  }
  fs.writeFileSync(tempPath, `${JSON.stringify(job, null, 2)}\n`, { encoding: 'utf8' })
  fs.renameSync(tempPath, finalPath)
  return job
}
