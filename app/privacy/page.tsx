import Link from 'next/link'
import { privacyHtml, privacyCss } from '@/lib/privacy-content'

// Kept outside the Termly-generated HTML so regenerating that policy doesn't
// remove it. Google's OAuth verification requires this disclosure for Gmail access.
function EmailImportSection() {
  const p = { 'data-custom-class': 'body_text', style: { marginTop: '12px', lineHeight: 1.5 } }
  return (
    <section id="emailimport" style={{ marginTop: '32px' }}>
      <h2 data-custom-class="heading_1">EMAIL IMPORT (GMAIL AND OUTLOOK)</h2>
      <p {...p}><em>Added 28 December 2026</em></p>
      <p {...p}>
        If you use <strong>Wrapped from your inbox</strong>, you can connect a Gmail or Outlook/Hotmail
        account so Dancetify can find dance class booking confirmations from the last 12 months and turn
        them into a Wrapped report. This report is separate from the rest of Dancetify: it uses only what
        is found in your emails and does not add anything to your class log.
      </p>
      <p {...p}>
        <strong>What we ask for.</strong> Read-only access to your mailbox: the Gmail permission
        &quot;gmail.readonly&quot;, or the Microsoft permission &quot;Mail.Read&quot;. We ask only when you
        click Connect, and only for that import. The permission technically covers your whole mailbox,
        but Dancetify only searches for and opens emails that look like class bookings.
      </p>
      <p {...p}>
        <strong>How your emails are handled.</strong> Your browser searches your mailbox, downloads the
        matching emails directly from Google or Microsoft, and reads them on your device. The contents of
        your emails (senders, subject lines and message text) are never sent to Dancetify&apos;s servers,
        never stored by us, never shared with anyone, and never read by a person.
      </p>
      <p {...p}>
        <strong>What we keep.</strong> Nothing. The classes found in your emails (studio, class name,
        teacher, dance style, date and time) and the report made from them stay in your browser and are
        never sent to or stored by Dancetify. They are kept in that browser tab only, so reloading the
        page doesn&apos;t lose your Wrapped, and are deleted when you close the tab or choose Start over.
        If you download your Wrapped card, that image is saved only on your device.
      </p>
      <p {...p}>
        <strong>How long we have access.</strong> Gmail access is revoked automatically as soon as the
        import finishes. For Outlook, the access token is held only in your browser&apos;s memory during
        the import and is then discarded; you can also remove Dancetify&apos;s permission at any time in
        your Microsoft account&apos;s app permissions settings. Dancetify does not store access tokens for
        either service.
      </p>
      <p {...p}>
        <strong>What we never do.</strong> We don&apos;t use data from your mailbox for advertising, we
        don&apos;t sell it, and we don&apos;t use it to train AI or machine learning models.
      </p>
      <p {...p}>
        <strong>Google API Services.</strong> Dancetify&apos;s use and transfer to any other app of
        information received from Google APIs will adhere to the{' '}
        <a data-custom-class="link" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>
    </section>
  )
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen">
      <header className="border-b border-white/40 px-6 py-5 backdrop-blur-md" style={{ backgroundColor: 'rgba(255,255,255,0.35)' }}>
        <div className="max-w-3xl mx-auto flex items-center gap-4">
          <Link href="/" className="text-sm text-gray-400 hover:text-gray-600 transition-colors">← Back</Link>
          <h1 className="text-lg font-bold text-gray-800">Privacy Policy</h1>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-6 py-10">
        <div
          className="rounded-2xl p-8"
          style={{ backgroundColor: 'rgba(255,255,255,0.6)', backdropFilter: 'blur(8px)', border: '1.5px solid rgba(255,255,255,0.7)' }}
        >
          <style dangerouslySetInnerHTML={{ __html: privacyCss }} />
          <div dangerouslySetInnerHTML={{ __html: privacyHtml }} />
          <EmailImportSection />
        </div>
      </div>
    </main>
  )
}
