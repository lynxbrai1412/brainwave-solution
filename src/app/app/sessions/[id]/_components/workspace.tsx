"use client"

import * as React from "react"
import { BookOpenIcon, ClipboardPenIcon, NotebookPenIcon } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { WsLearner, WsObjective, WsSection } from "../_lib/types"
import { RosterPanel } from "./roster-panel"
import { EvidencePanel } from "./evidence-panel"
import { PlanPanel, type WsResource } from "./plan-panel"
import { NotesPanel } from "./notes-panel"
import { CompletePanel } from "./complete-panel"

export function Workspace(props: {
  occurrenceId: string
  status: string
  startsAt: string
  checkInOpen: boolean
  learners: WsLearner[]
  objectives: WsObjective[]
  selectedCodes: string[]
  plan: WsSection[]
  templates: { id: string; title: string; durationMins: number }[]
  tutorNotes: string
  resources: WsResource[]
}) {
  const [active, setActive] = React.useState(props.learners[0]?.learnerId ?? "")
  const delivered = props.status === "DELIVERED"
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)]">
      <div className="space-y-5">
        <RosterPanel
          occurrenceId={props.occurrenceId}
          status={props.status}
          checkInOpen={props.checkInOpen}
          learners={props.learners}
          activeLearnerId={active}
          onSelect={setActive}
        />
        <CompletePanel occurrenceId={props.occurrenceId} status={props.status} startsAt={props.startsAt} learners={props.learners} />
      </div>
      <Tabs defaultValue="evidence" className="min-w-0">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
          <TabsTrigger value="evidence"><ClipboardPenIcon /> Evidence</TabsTrigger>
          <TabsTrigger value="plan"><BookOpenIcon /> Plan &amp; resources</TabsTrigger>
          <TabsTrigger value="notes"><NotebookPenIcon /> Tutor notes</TabsTrigger>
        </TabsList>
        <TabsContent value="evidence">
          <EvidencePanel
            occurrenceId={props.occurrenceId}
            delivered={delivered}
            learners={props.learners}
            objectives={props.objectives}
            selectedCodes={props.selectedCodes}
            activeLearnerId={active}
            onSelect={setActive}
          />
        </TabsContent>
        <TabsContent value="plan">
          <PlanPanel
            occurrenceId={props.occurrenceId}
            objectives={props.objectives}
            selectedCodes={props.selectedCodes}
            plan={props.plan}
            templates={props.templates}
            resources={props.resources}
          />
        </TabsContent>
        <TabsContent value="notes">
          <NotesPanel occurrenceId={props.occurrenceId} initial={props.tutorNotes} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
