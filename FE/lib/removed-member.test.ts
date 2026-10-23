import { describe, expect, it } from "vitest"

import { REMOVED_MARKER, removedPeopleHelp, removedPerson, type RemovedMarkerFields } from "./removed-member"

const member: RemovedMarkerFields = {
  assigneeId: "lan",
  managerId: "mia",
  assigneeRemoved: false,
  assigneeRemovedFrom: null,
  assigneeRemovedName: null,
  managerRemoved: false,
  managerRemovedFrom: null,
  managerRemovedName: null,
}

describe("removedPerson (D13, the server's fields only)", () => {
  it("is null for a member, for nobody, and for a server before D13 (fields absent)", () => {
    expect(removedPerson(member, "assignee")).toBeNull()
    expect(removedPerson(member, "manager")).toBeNull()
    expect(removedPerson({ ...member, assigneeId: null, assigneeRemoved: true }, "assignee")).toBeNull()
    expect(removedPerson({ assigneeId: "lan", managerId: "mia" }, "assignee")).toBeNull()
    expect(removedPerson({ assigneeId: "lan", managerId: "mia" }, "manager")).toBeNull()
    expect(removedPerson(null, "assignee")).toBeNull()
  })

  it("keeps the name the server sent and says where they were removed from", () => {
    const task = {
      ...member,
      assigneeRemoved: true,
      assigneeRemovedFrom: "AGENCY",
      assigneeRemovedName: " Lan Editor ",
      managerRemoved: true,
      managerRemovedFrom: "FOLDER",
      managerRemovedName: "Mia",
    } satisfies RemovedMarkerFields
    expect(removedPerson(task, "assignee")).toEqual({ userId: "lan", name: "Lan Editor", from: "AGENCY" })
    expect(removedPerson(task, "manager")).toEqual({ userId: "mia", name: "Mia", from: "FOLDER" })
  })

  it("reads a missing place as the folder (true of anyone marked removed) and never shows an empty name", () => {
    expect(removedPerson({ ...member, assigneeRemoved: true }, "assignee")).toEqual({
      userId: "lan",
      name: "Former member",
      from: "FOLDER",
    })
  })

  it("marks with a word, not a colour: the agency wording for AGENCY, a folder wording true even for someone who left", () => {
    expect(REMOVED_MARKER).toEqual({ AGENCY: "Removed from the agency", FOLDER: "No longer in the folder" })
  })
})

describe("removedPeopleHelp", () => {
  const lan = { userId: "lan", name: "Lan", from: "AGENCY" as const }
  const mia = { userId: "mia", name: "Mia", from: "FOLDER" as const }
  const open = { status: "Đang thực hiện", isArchived: false }

  it("says the name stays, that notifications stop, and who can hand an open task on", () => {
    expect(removedPeopleHelp({ assignee: lan, manager: null }, open)).toEqual([
      "Someone no longer in the agency or the folder keeps their name on the task, so the record of who worked on it stays.",
      "They no longer get notifications about this task.",
      "A folder Owner or Supervisor can assign the task to someone else.",
    ])
    expect(removedPeopleHelp({ assignee: null, manager: mia }, open)[2]).toBe("A folder Owner or Supervisor can pick another Manager.")
    expect(removedPeopleHelp({ assignee: lan, manager: mia }, open)[2]).toBe(
      "A folder Owner or Supervisor can assign the task to someone else and pick another Manager."
    )
  })

  it("never offers reassigning where the server refuses it: Completed, cancelled, archived, or a status it doesn't know", () => {
    // assignTask: TASK_COMPLETED_REOPEN_FIRST on Hoàn tất, TASK_ARCHIVED on a cancelled or archived task.
    for (const task of [
      { status: "Hoàn tất" },
      { status: "Đã huỷ" },
      { status: "Đã hủy" },
      { status: "Đang thực hiện", isArchived: true },
      { status: null },
    ]) {
      const alone = removedPeopleHelp({ assignee: lan, manager: null }, task)
      expect(alone).toHaveLength(2)
      expect(alone.join(" ")).not.toMatch(/assign/i)
      // The Manager can still be changed (updateTask has no status rule), so that line stays.
      expect(removedPeopleHelp({ assignee: lan, manager: mia }, task)[2]).toBe("A folder Owner or Supervisor can pick another Manager.")
    }
  })

  it("never claims email, chat apps or a return to the queue", () => {
    const text = removedPeopleHelp({ assignee: lan, manager: mia }, open).join(" ")
    expect(text).not.toMatch(/email|whatsapp|slack|zalo|queue|marketplace/i)
  })
})
