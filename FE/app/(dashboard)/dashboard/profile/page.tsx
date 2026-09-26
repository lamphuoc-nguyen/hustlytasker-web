import ChangePasswordCard from "@/components/dashboard/change-password-card"
import InterfacePreferencesCard from "@/components/dashboard/interface-preferences-card"
import PayoutDetailsCard from "@/components/dashboard/payout-details-card"
import ProfileEditForm from "@/components/dashboard/profile-edit-form"
import SignOutEverywhereCard from "@/components/dashboard/sign-out-everywhere-card"

export default function ProfilePage() {
  return (
    <div className="flex flex-col gap-6">
      <ProfileEditForm />
      {/* Same column split as the form above, so the cards line up under it rather than under the preview. */}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          <InterfacePreferencesCard />
          <PayoutDetailsCard />
          <ChangePasswordCard />
          <SignOutEverywhereCard />
        </div>
      </div>
    </div>
  )
}
