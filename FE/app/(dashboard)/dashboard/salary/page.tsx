import SalaryRoute from "@/components/dashboard/my-pay/salary-route"

/**
 * Salary for payroll readers, My pay for everyone else (owner decision D2). The choice is made on the client, from the
 * caller's agency role and board access, before either view mounts.
 */
export default function SalaryPage() {
  return <SalaryRoute />
}
