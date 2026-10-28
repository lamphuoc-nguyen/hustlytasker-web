import ChangePasswordCard from "@/components/dashboard/change-password-card"
import InterfacePreferencesCard from "@/components/dashboard/interface-preferences-card"
import MyPendingPayCard from "@/components/dashboard/my-pending-pay-card"
import PayoutDetailsCard from "@/components/dashboard/payout-details-card"
import YourAccessCard from "@/components/dashboard/profile/your-access-card"
import ProfileEditForm from "@/components/dashboard/profile-edit-form"
import SignOutEverywhereCard from "@/components/dashboard/sign-out-everywhere-card"
import TimeZoneCard from "@/components/dashboard/profile/time-zone-card"

export default function ProfilePage() {
  return (
    <div className="flex flex-col gap-6">
      <ProfileEditForm />
      {/* Same column split as the form above, so the cards line up under it rather than under the preview. */}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          {/* WP3.E · "What may I do?": the caller's access in the open folder, read from what the API sent (D1). */}
          <YourAccessCard />
          <InterfacePreferencesCard />
          {/* V103 — the zone deadline notices, e-mails and exports are written in; follows the browser unless picked here. */}
          <TimeZoneCard />
          {/* Spec v2 §4/Q4 — the editor's own pending pay, with the Overdue tasks it leaves out, beside how they're paid.
              CO-12: a summary that links to the full screen (My pay, or Salary for a payroll reader). */}
          <MyPendingPayCard />
          <PayoutDetailsCard />
          <ChangePasswordCard />
          <SignOutEverywhereCard />
        </div>
      </div>
    </div>
  )
}
