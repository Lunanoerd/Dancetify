'use client'

// Microsoft sign-in popup lands here, hands the result back to the
// Dancetify tab that opened it, and closes itself.
import { useEffect } from 'react'

export default function OutlookRedirectPage() {
  useEffect(() => {
    import('@azure/msal-browser/redirect-bridge')
      .then(({ broadcastResponseToMainFrame }) => broadcastResponseToMainFrame())
      .catch(() => {})
  }, [])
  return null
}
