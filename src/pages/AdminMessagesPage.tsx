import { PageContainer, PageHeader } from '@/components/layout'
import { MessagesManager } from '@/features/dashboard/MessagesManager'
import { usePageTitle } from '@/hooks/usePageTitle'

export default function AdminMessagesPage() {
  usePageTitle('Messages')
  return (
    <PageContainer>
      <PageHeader
        title="Messages"
        lead="Reply to purchasers in realtime. Set yourself Away to let the AI assistant cover quiet hours."
      />
      <MessagesManager />
    </PageContainer>
  )
}
