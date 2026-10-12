"use client"

import { useState } from "react"
import { Building2, Plus } from "lucide-react"

import { cn } from "@/lib/utils"
import type { ClientResponse } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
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
import type { ClientSelection } from "@/components/dashboard/create-task/types"

interface NoClientOption {
  type: "none"
  id: "no-client"
  label: string
  searchText: string
}

interface ExistingClientOption {
  type: "existing"
  id: string
  clientId: number
  name: string
  parentName: string | null
  searchText: string
}

interface NewClientOption {
  type: "new"
  id: string
  name: string
  searchText: string
}

type ClientPickerItem = NoClientOption | ExistingClientOption | NewClientOption

/**
 * Same comparison as the backend's duplicate-name check
 * (ClientServiceImpl.normalize: NFC + lowercase), plus a trim so a stray
 * space doesn't turn an existing client into a "Create client" row.
 */
function normalizeClientName(name: string) {
  return name.normalize("NFC").trim().toLowerCase()
}

function buildExistingOption(id: number, name: string, parentName: string | null): ExistingClientOption {
  return {
    type: "existing",
    id: `client:${id}`,
    clientId: id,
    name,
    parentName,
    searchText: `${name} ${parentName ?? ""}`,
  }
}

function buildNewOption(name: string): NewClientOption {
  return { type: "new", id: `new:${normalizeClientName(name)}`, name, searchText: name }
}

function existingLabel(option: ExistingClientOption) {
  return option.parentName ? `${option.parentName} › ${option.name}` : option.name
}

function ClientOptionLabel({ option, inTrigger = false }: { option: ClientPickerItem; inTrigger?: boolean }) {
  if (option.type === "new" && !inTrigger) {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <Plus className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{`Create client "${option.name}"`}</span>
      </span>
    )
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Building2 className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate">
        {option.type === "none" ? option.label : option.type === "new" ? option.name : existingLabel(option)}
      </span>
      {option.type === "new" && <Badge variant="secondary">New</Badge>}
    </span>
  )
}

export interface ClientPickerProps {
  /** `getClients` result — root clients, each with one level of `subsidiaries`. */
  clients: ClientResponse[]
  loading: boolean
  error: string | null
  value: ClientSelection | null
  onValueChange: (value: ClientSelection | null) => void
  placeholder?: string
  triggerClassName?: string
}

/**
 * Client search/select for the create-task wizard — same trigger + searchable
 * list shape as AssigneePicker. Typing a name that matches no root client adds
 * a "Create client" row; picking it stores the name as a `new` selection, and
 * the client itself is only created on submit (see submitTaskWizard).
 */
export default function ClientPicker({
  clients,
  loading,
  error,
  value,
  onValueChange,
  placeholder = "No client",
  triggerClassName,
}: ClientPickerProps) {
  const [query, setQuery] = useState("")
  const noClientOption: NoClientOption = {
    type: "none",
    id: "no-client",
    label: placeholder,
    searchText: `${placeholder} none clear`,
  }
  const existingOptions = clients.flatMap((root) => [
    buildExistingOption(root.id, root.name, null),
    ...(root.subsidiaries ?? []).map((sub) => buildExistingOption(sub.id, sub.name, root.name)),
  ])

  let selectedOption: ClientPickerItem = noClientOption
  if (value?.kind === "new") {
    selectedOption = buildNewOption(value.name)
  } else if (value?.kind === "existing") {
    selectedOption =
      existingOptions.find((o) => o.clientId === value.id) ?? buildExistingOption(value.id, value.label, null)
  }

  // Filtered by hand and passed as `filteredItems`, same reason as AssigneePicker:
  // ComboboxGroup renders exactly the items it's given, so grouping + search only
  // work together this way.
  const typedName = query.trim()
  const normalizedQuery = normalizeClientName(query)
  const filteredExistingOptions = normalizedQuery
    ? existingOptions.filter((o) => normalizeClientName(o.searchText).includes(normalizedQuery))
    : existingOptions
  const filteredNoClientOptions =
    !normalizedQuery || noClientOption.searchText.toLowerCase().includes(normalizedQuery) ? [noClientOption] : []

  // New clients are created as root clients, and the backend only rejects a name
  // already taken by a sibling — so only a root client with the same name hides
  // this row. Also hidden while the list is loading or failed to load, since
  // there's nothing to check the name against yet.
  const nameTaken = clients.some((c) => normalizeClientName(c.name) === normalizedQuery)
  const createOption = typedName && !loading && !error && !nameTaken ? buildNewOption(typedName) : null

  const createOptions = createOption ? [createOption] : []
  const allOptions: ClientPickerItem[] = [noClientOption, ...existingOptions, ...createOptions]
  const filteredItems: ClientPickerItem[] = [...filteredNoClientOptions, ...filteredExistingOptions, ...createOptions]

  function handleChange(next: ClientPickerItem | null) {
    if (!next || next.type === "none") onValueChange(null)
    else if (next.type === "new") onValueChange({ kind: "new", name: next.name })
    else onValueChange({ kind: "existing", id: next.clientId, label: existingLabel(next) })
  }

  return (
    <Combobox
      items={allOptions}
      filteredItems={filteredItems}
      onInputValueChange={setQuery}
      value={selectedOption}
      onValueChange={handleChange}
      itemToStringValue={(item: ClientPickerItem) => item.searchText}
      isItemEqualToValue={(a: ClientPickerItem, b: ClientPickerItem) => a.id === b.id}
      autoHighlight
    >
      <ComboboxTrigger
        render={<Button type="button" variant="outline" className={cn("justify-between font-normal", triggerClassName)} />}
      >
        <ComboboxValue placeholder={placeholder}>
          {(option: ClientPickerItem | null) => <ClientOptionLabel option={option ?? noClientOption} inTrigger />}
        </ComboboxValue>
      </ComboboxTrigger>

      <ComboboxContent>
        <ComboboxInput showTrigger={false} placeholder="Search or create a client..." className="mb-1" />
        {loading && <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading clients...</p>}
        {error && <p className="px-2 py-1.5 text-xs text-destructive">{error}</p>}
        <ComboboxEmpty>{loading || error ? null : "No brands found."}</ComboboxEmpty>
        <ComboboxList className="max-h-[172px] overflow-y-auto">
          {filteredNoClientOptions.map((option) => (
            <ComboboxItem key={option.id} value={option}>
              <ClientOptionLabel option={option} />
            </ComboboxItem>
          ))}

          {filteredExistingOptions.length > 0 && (
            <>
              {filteredNoClientOptions.length > 0 && <ComboboxSeparator />}
              <ComboboxGroup items={filteredExistingOptions}>
                <ComboboxLabel>Brands</ComboboxLabel>
                <ComboboxCollection>
                  {(option: ExistingClientOption) => (
                    <ComboboxItem key={option.id} value={option}>
                      <ClientOptionLabel option={option} />
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            </>
          )}

          {createOption && (
            <>
              {(filteredNoClientOptions.length > 0 || filteredExistingOptions.length > 0) && <ComboboxSeparator />}
              <ComboboxItem value={createOption}>
                <ClientOptionLabel option={createOption} />
              </ComboboxItem>
            </>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
