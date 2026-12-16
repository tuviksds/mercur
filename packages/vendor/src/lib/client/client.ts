import { createClient, InferClient, vendorAuth } from '@mercurjs/client'
import { Routes } from '@mercurjs/core/_generated'
import config from 'virtual:mercur/config'

import { assetUrl } from '../../utils/asset-url'
import { clearAuthToken, getAuthHeaders } from './auth-token'

export const backendUrl = config.backendUrl ?? 'http://localhost:9000'

/** Сообщает о результате HTTP и позволяет заменить переход при отказе входа. */
const notifyResponse = (detail: { path: string; method: string; status: number }) =>
  window.dispatchEvent(new CustomEvent("mercur:http-response", { detail, cancelable: detail.status === 401 }))

export const sdk: InferClient<Routes> = createClient({
  baseUrl: backendUrl,
  fetchOptions: {
    credentials: 'same-origin',
  },
  auth: vendorAuth(),
  onResponse: notifyResponse,
})

export const fetchQuery = async (
  url: string,
  {
    method,
    body,
    query,
    headers,
  }: {
    method: 'GET' | 'POST' | 'DELETE'
    body?: object
    query?: Record<string, string | number | object>
    headers?: { [key: string]: string }
  }
) => {
  const params = Object.entries(query || {}).reduce((acc, [key, value]) => {
    if (value !== null && value !== undefined && value !== '') {
      if (Array.isArray(value)) {
        const arrayParams = value
          .map(
            (item) =>
              `${encodeURIComponent(key)}[]=${encodeURIComponent(item)}`
          )
          .join('&')
        if (acc) {
          acc += '&' + arrayParams
        } else {
          acc = arrayParams
        }
      } else {
        const separator = acc ? '&' : ''
        const serializedValue =
          typeof value === 'object' ? JSON.stringify(value) : value
        acc += `${separator}${encodeURIComponent(key)}=${encodeURIComponent(serializedValue)}`
      }
    }
    return acc
  }, '')

  const response = await fetch(
    `${backendUrl}${url}${params ? `?${params}` : ''}`,
    {
      method,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(await getAuthHeaders()),
        ...headers,
      },
      body: body ? JSON.stringify(body) : null,
    }
  )

  if (!response.ok) {
    const useDefault = notifyResponse({ path: new URL(response.url).pathname, method, status: response.status })

    if (response.status === 401) {
      clearAuthToken()
      if (useDefault) {
        window.location.href = `${assetUrl('/login')}?reason=Unauthorized`
        return
      }
    }

    const errorData = await response.json().catch(() => null)
    const message = errorData?.message || response.statusText || 'Server error'
    throw Object.assign(new Error(message), { status: response.status })
  }

  const data = await response.json()
  notifyResponse({ path: new URL(response.url).pathname, method, status: response.status })
  return data
}
