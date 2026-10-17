import { describe, expect, it } from "vitest"
import { folderScopeFromLocation, monthFolderHref, withFolderScope } from "./folder-navigation"

describe("folder URL context", () => {
  it("separates Global View, a month folder and a project subfolder", () => {
    expect(folderScopeFromLocation("/dashboard/tasks", new URLSearchParams())).toBeNull()
    expect(folderScopeFromLocation("/dashboard/folders/oct", new URLSearchParams())).toBe("oct")
    expect(folderScopeFromLocation("/dashboard/projects/34", new URLSearchParams("folder=sub&folderScope=oct"))).toBe("oct")
    expect(folderScopeFromLocation("/dashboard/brand-folders/group", new URLSearchParams())).toBeNull()
  })
  it("keeps subfolder/view/task selections while replacing only source folder", () => {
    expect(withFolderScope("/dashboard/projects/34?folder=sub&view=list&task=123#notes", "oct"))
      .toBe("/dashboard/projects/34?folder=sub&view=list&task=123&folderScope=oct#notes")
    expect(withFolderScope("/dashboard/projects/34?folderScope=old", "new")).toBe("/dashboard/projects/34?folderScope=new")
    expect(monthFolderHref("oct/year")).toBe("/dashboard/folders/oct%2Fyear")
  })
})
