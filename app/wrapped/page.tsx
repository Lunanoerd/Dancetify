import type { Metadata } from 'next'
import { EmailWrapped } from '@/components/EmailWrapped'

export const metadata: Metadata = {
  title: 'Dancetify Wrapped from your inbox',
  description: 'Turn a year of dance class booking emails into your Dancetify Wrapped. Your emails are read in your browser only.',
}

export default function EmailWrappedPage() {
  return <EmailWrapped />
}
