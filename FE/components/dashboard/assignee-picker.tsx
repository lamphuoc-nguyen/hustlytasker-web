"use client"

import { useState } from "react"
import { cn, getInitials } from "@/lib/utils"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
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
        <AvatarFallback className="text-[9px]">{getInitials(option.label)}</AvatarFallback>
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
          <AvatarFallback className="text-[9px]">{getInitials(option.label)}</AvatarFallback>
        </Avatar>
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="gap-1 whitespace-nowrap">
          <span>{option.label}</span>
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
  value,
  onValueChange,
  currentUserId,
  placeholder = "No assignee",
  triggerClassName,
}: AssigneePickerProps) {
  const [query, setQuery] = useState("")
  const noAssigneeOption = buildNoAssigneeOption(placeholder)
  const memberOptions = members.map((m) => buildMemberOption(m, currentUserId))
  const allOptions = [noAssigneeOption, ...memberOptions]
  const selectedOption: AssigneeSelectionItem =
    (value ? memberOptions.find((m) => m.value === value) : undefined) ??
    (value && displayMember?.userId === value ? buildMemberOption(displayMember, currentUserId) : noAssigneeOption)

  // ComboboxGroup's `items` prop renders exactly what it's given rather than
  // pulling from the root's internal filtered list (see base-ui's
  // ComboboxGroup/ComboboxCollection source), so grouping + search-as-you-type
  // only works together if we filter ourselves and hand base-ui the result via
  // `filteredItems` instead of relying on its built-in filtering.
  const normalizedQuery = query.trim().toLowerCase()
  const filteredMemberOptions = normalizedQuery
    ? memberOptions.filter((m) => m.searchText.toLowerCase().includes(normalizedQuery))
    : memberOptions
  const filteredNoAssigneeOptions =
    !normalizedQuery || noAssigneeOption.searchText.toLowerCase().includes(normalizedQuery)
      ? [noAssigneeOption]
      : []
  const filteredItems = [...filteredNoAssigneeOptions, ...filteredMemberOptions]

  function handleChange(next: AssigneeSelectionItem | null) {
    onValueChange(next && next.type === "member" ? next.value : null)
  }

  return (
    <Combobox
      items={allOptions}
      filteredItems={filteredItems}
      onInputValueChange={setQuery}
      value={selectedOption}
      onValueChange={handleChange}
      itemToStringValue={(item: AssigneeSelectionItem) => item.searchText}
      isItemEqualToValue={(a: AssigneeSelectionItem, b: AssigneeSelectionItem) => a.id === b.id}
      autoHighlight
    >
      <ComboboxTrigger
        render={<Button type="button" variant="outline" className={cn("justify-between font-normal", triggerClassName)} />}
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
        <ComboboxList className="max-h-[172px] overflow-y-auto">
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
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
