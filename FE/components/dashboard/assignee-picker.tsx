"use client"

import { useEffect, useId, useState } from "react"
import { cn, getInitials } from "@/lib/utils"
import { useAssignableOutsiders } from "@/lib/hooks/use-assignable-outsiders"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { REMOVED_MARKER, type RemovedPerson } from "@/lib/removed-member"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxTrigger,
  ComboboxValue,
} from "@/components/ui/combobox"
import { Item, ItemContent, ItemMedia, ItemTitle } from "@/components/ui/item"
import { UserIcon } from "lucide-react"

interface NoAssigneeOption {
  type: "none"
  id: "no-assignee"
  value: null
  label: string
  searchText: string
}

interface MemberOption {
  type: "member"
  id: string
  value: string
  label: string
  avatarUrl: string | null
  isCurrentUser: boolean
  searchText: string
}

type AssigneeSelectionItem = NoAssigneeOption | MemberOption

function buildNoAssigneeOption(label: string): NoAssigneeOption {
  return { type: "none", id: "no-assignee", value: null, label, searchText: `${label} unassigned clear` }
}

function buildMemberOption(member: WorkspaceMemberRow, currentUserId?: string | null): MemberOption {
  const label = memberDisplayName(member)
  return {
    type: "member",
    id: member.userId,
    value: member.userId,
    label,
    avatarUrl: member.avatarUrl,
    isCurrentUser: member.userId === currentUserId,
    searchText: `${label} ${member.username ?? ""}`,
  }
}

/** D13: the removed person as the current value only — the name the server sent, no avatar (the roster has none). */
function buildRemovedOption(person: RemovedPerson, currentUserId?: string | null): MemberOption {
  return {
    type: "member",
    id: person.userId,
    value: person.userId,
    label: person.name,
    avatarUrl: null,
    isCurrentUser: person.userId === currentUserId,
    searchText: person.name,
  }
}

function AssigneeTriggerLabel({
  option,
  placeholder,
}: {
  option: NoAssigneeOption | MemberOption | null
  placeholder: string
}) {
  if (!option || option.type === "none") {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <UserIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{option?.label ?? placeholder}</span>
      </span>
    )
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar size="sm">
        <AvatarImage src={option.avatarUrl ?? undefined} alt={option.label} />
        <AvatarFallback>{getInitials(option.label)}</AvatarFallback>
      </Avatar>
      <span className="truncate">{option.label}</span>
    </span>
  )
}

function AssigneeListRow({ option }: { option: AssigneeSelectionItem }) {
  if (option.type === "none") {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <UserIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{option.label}</span>
      </span>
    )
  }
  return (
    <Item size="xs" className="p-0">
      <ItemMedia>
        <Avatar size="sm">
          <AvatarImage src={option.avatarUrl ?? undefined} alt={option.label} />
          <AvatarFallback>{getInitials(option.label)}</AvatarFallback>
        </Avatar>
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="gap-1 whitespace-nowrap">
          <span className="truncate">{option.label}</span>
          {option.isCurrentUser && <span className="font-normal text-muted-foreground">(You)</span>}
        </ItemTitle>
      </ItemContent>
    </Item>
  )
}

export interface AssigneePickerProps {
  members: WorkspaceMemberRow[]
  /** Current row value may be outside the common members eligible for a bulk edit. Display it without adding an option. */
  displayMember?: WorkspaceMemberRow | null
  /**
   * D13 — the task's current person when the server marks them removed (from the agency or the folder). The trigger keeps
   * their name with the marker word under it, and they are never offered as a pick, whatever `members` holds (a roster
   * read before the removal still lists them).
   */
  removedPerson?: RemovedPerson | null
  /**
   * The folder an Editor pick is for: the list also offers the agency's people who are not in it, since assigning one
   * adds them to it. Leave it out for a Manager pick (a Manager must be in the folder) and for a selection across folders.
   */
  agencyFolderId?: string | null
  /** Selected assignee's userId, or null for unassigned. */
  value: string | null
  onValueChange: (userId: string | null) => void
  currentUserId?: string | null
  placeholder?: string
  triggerClassName?: string
}

/**
 * Assignee search/select — a trigger button showing the current assignee
 * (avatar + name) that opens a searchable, grouped member list. Used both
 * for the compact per-row picker in the tasks table and the full-width
 * picker in the create-task wizard.
 */
export default function AssigneePicker({
  members,
  displayMember,
  removedPerson,
  agencyFolderId,
  value,
  onValueChange,
  currentUserId,
  placeholder = "No assignee",
  triggerClassName,
}: AssigneePickerProps) {
  const [query, setQuery] = useState("")
  const markerId = useId()
  const { outsiders, load: loadOutsiders } = useAssignableOutsiders(agencyFolderId)
  // D13: shown as the current value only while it IS the value; never a pick target.
  const removed = removedPerson && value === removedPerson.userId ? removedPerson : null
  const pickable = removedPerson ? members.filter((m) => m.userId !== removedPerson.userId) : members
  const noAssigneeOption = buildNoAssigneeOption(placeholder)
  const memberOptions = pickable.map((m) => buildMemberOption(m, currentUserId))
  // Never someone the roster holds (an answer read before they joined), nor the removed person (D13).
  const outsiderOptions = outsiders
    .filter((o) => o.userId !== removedPerson?.userId && !members.some((m) => m.userId === o.userId))
    .map((o) => buildMemberOption(o, currentUserId))
  const allOptions = [noAssigneeOption, ...memberOptions, ...outsiderOptions]
  // An outsider stays named once picked: the roster only holds them after the server has added them.
  const selectedOption: AssigneeSelectionItem = removed
    ? buildRemovedOption(removed, currentUserId)
    : ((value ? [...memberOptions, ...outsiderOptions].find((m) => m.value === value) : undefined) ??
      (value && displayMember?.userId === value && displayMember.userId !== removedPerson?.userId
        ? buildMemberOption(displayMember, currentUserId)
        : noAssigneeOption))

  // A value nobody here can name (a saved draft, a row that remounted after a pick): the outsiders may hold it.
  const unnamed = Boolean(value) && !removed && selectedOption.type === "none"
  useEffect(() => {
    if (unnamed) loadOutsiders()
  }, [unnamed, loadOutsiders])

  // ComboboxGroup's `items` prop renders exactly what it's given rather than
  // pulling from the root's internal filtered list (see base-ui's
  // ComboboxGroup/ComboboxCollection source), so grouping + search-as-you-type
  // only works together if we filter ourselves and hand base-ui the result via
  // `filteredItems` instead of relying on its built-in filtering.
  const normalizedQuery = query.trim().toLowerCase()
  const filteredMemberOptions = normalizedQuery
    ? memberOptions.filter((m) => m.searchText.toLowerCase().includes(normalizedQuery))
    : memberOptions
  const filteredOutsiderOptions = normalizedQuery
    ? outsiderOptions.filter((o) => o.searchText.toLowerCase().includes(normalizedQuery))
    : outsiderOptions
  const filteredNoAssigneeOptions =
    !normalizedQuery || noAssigneeOption.searchText.toLowerCase().includes(normalizedQuery)
      ? [noAssigneeOption]
      : []
  const filteredItems = [...filteredNoAssigneeOptions, ...filteredMemberOptions, ...filteredOutsiderOptions]

  function handleChange(next: AssigneeSelectionItem | null) {
    onValueChange(next && next.type === "member" ? next.value : null)
  }

  const picker = (
    <Combobox
      items={allOptions}
      filteredItems={filteredItems}
      onInputValueChange={setQuery}
      onOpenChange={(open) => {
        if (open) loadOutsiders()
      }}
      value={selectedOption}
      onValueChange={handleChange}
      itemToStringValue={(item: AssigneeSelectionItem) => item.searchText}
      isItemEqualToValue={(a: AssigneeSelectionItem, b: AssigneeSelectionItem) => a.id === b.id}
      autoHighlight
    >
      <ComboboxTrigger
        render={
          <Button
            type="button"
            variant="outline"
            aria-describedby={removed ? markerId : undefined}
            className={cn("justify-between font-normal", removed && "border-dashed", triggerClassName)}
          />
        }
      >
        <ComboboxValue placeholder={placeholder}>
          {(option: AssigneeSelectionItem | null) => (
            <AssigneeTriggerLabel option={option} placeholder={placeholder} />
          )}
        </ComboboxValue>
      </ComboboxTrigger>

      <ComboboxContent className="w-max min-w-(--anchor-width) max-w-64">
        <ComboboxInput showTrigger={false} placeholder="Search members..." className="mb-1" />
        <ComboboxEmpty>No members found.</ComboboxEmpty>
        {/* Caps the open list to ~3 rows before scrolling, instead of growing to fit every member — same rule as other comboboxes in this app (see ComboboxInput usages elsewhere), recomputed for these taller avatar rows. */}
        <ComboboxList className="max-h-[172px] overflow-x-hidden overflow-y-auto">
          {filteredNoAssigneeOptions.map((option) => (
            <ComboboxItem key={option.id} value={option}>
              <AssigneeListRow option={option} />
            </ComboboxItem>
          ))}

          {filteredMemberOptions.length > 0 && (
            <>
              {filteredNoAssigneeOptions.length > 0 && <ComboboxSeparator />}
              <ComboboxGroup items={filteredMemberOptions}>
                <ComboboxLabel>Team members</ComboboxLabel>
                <ComboboxCollection>
                  {(member: MemberOption) => (
                    <ComboboxItem key={member.id} value={member}>
                      <AssigneeListRow option={member} />
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            </>
          )}

          {filteredOutsiderOptions.length > 0 && (
            <>
              {(filteredNoAssigneeOptions.length > 0 || filteredMemberOptions.length > 0) && <ComboboxSeparator />}
              <ComboboxGroup items={filteredOutsiderOptions}>
                <ComboboxLabel>Others in this agency</ComboboxLabel>
                <p className="px-2 pb-1 type-meta text-muted-foreground">Picking someone adds them to this folder as Editor.</p>
                <ComboboxCollection>
                  {(member: MemberOption) => (
                    <ComboboxItem key={member.id} value={member}>
                      <AssigneeListRow option={member} />
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            </>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
  if (!removed) return picker
  // The trigger is one short line (a 168 px list column), so the marker gets its own line under it: the word, 12 px.
  return (
    <div data-slot="assignee-picker-removed" className="flex min-w-0 flex-col gap-0.5">
      {picker}
      <span id={markerId} className="px-2 type-meta font-normal text-muted-foreground">
        {REMOVED_MARKER[removed.from]}
      </span>
    </div>
  )
}
