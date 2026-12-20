"use client"

import { SendIcon } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { replyAction } from "../actions"

export function ReplyForm({ threadId }: { threadId: string }) {
  return (
    <ActionForm action={replyAction} resetOnSuccess className="space-y-2">
      <input type="hidden" name="threadId" value={threadId} />
      <label htmlFor="reply" className="sr-only">Your reply</label>
      <Textarea id="reply" name="body" rows={3} placeholder="Write a reply…" required />
      <div className="flex justify-end">
        <SubmitButton pendingText="Sending…"><SendIcon /> Send</SubmitButton>
      </div>
    </ActionForm>
  )
}
