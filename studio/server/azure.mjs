import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { reserve, settle, release } from './budget.mjs'
import { liveSettings } from './admin.mjs'

export async function bearer() {
  const { stdout } = await promisify(execFile)(
    'az',
    [
      'account',
      'get-access-token',
      '--resource',
      'https://cognitiveservices.azure.com/',
      '--query',
      'accessToken',
      '-o',
      'tsv',
      '--only-show-errors',
    ],
    { timeout: 15000 },
  ).catch(() => {
    throw Error('Azure authentication failed')
  })
  if (!stdout.trim()) throw Error('Azure authentication failed')
  return 'Bearer ' + stdout.trim()
}

// Text requests only. Allow one token per serialized byte plus framing.
// Successful responses without usage retain the full estimated charge.
// jobId binds the reservation to an open budget job, so the job's own ceiling
// applies as well as the total cap.
export async function metered(source, request, send, jobId = null) {
  const body = JSON.stringify(request)
  const estimated = Buffer.byteLength(body) + 1024
  const max = request.max_output_tokens ?? request.max_completion_tokens
  const id = reserve({
    source,
    deployment: request.model,
    estimatedInputTokens: estimated,
    maxOutputTokens: max,
    jobId,
  })
  let usage
  try {
    usage = await send(body)
  } catch (e) {
    release(id)
    throw e
  }
  const inputTokens = usage?.input_tokens ?? usage?.prompt_tokens
  const outputTokens = usage?.output_tokens ?? usage?.completion_tokens
  const cachedInputTokens =
    usage?.input_tokens_details?.cached_tokens ??
    usage?.prompt_tokens_details?.cached_tokens ??
    0
  const valid =
    [inputTokens, outputTokens, cachedInputTokens].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) && cachedInputTokens <= inputTokens
  const counts = valid
    ? { inputTokens, outputTokens, cachedInputTokens }
    : {
        inputTokens: estimated,
        outputTokens: max,
        cachedInputTokens: 0,
        status: 'estimated',
      }
  return { usage: counts, costUsd: settle(id, counts) }
}
export async function responses(source, payload, authorization, jobId = null) {
  const { resource, activeDeployment, reasoningEffort } = liveSettings()
  const request = {
    ...payload,
    model: activeDeployment,
    store: false,
    reasoning: { effort: reasoningEffort },
  }
  let result
  const bill = await metered(
    source,
    request,
    async (body) => {
      const response = await fetch(
        'https://' + resource + '.openai.azure.com/openai/v1/responses',
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(75000),
          headers: {
            Authorization: authorization ?? (await bearer()),
            'Content-Type': 'application/json',
          },
          body,
        },
      )
      if (!response.ok)
        throw Object.assign(Error('Azure request failed'), {
          status: response.status,
          retryAfter: Number(response.headers.get('retry-after')),
        })
      result = await response.json()
      if (result.error || result.status === 'failed')
        throw Error('Azure request failed')
      return result.usage
    },
    jobId,
  )
  return { output: result.output, ...bill }
}
