import Navbar from "@/components/layout/navbar"
import Footer from "@/components/layout/footer"

/** Frame of a signed-out page (home, pricing): the public navbar, the page, the footer with the legal links. */
export default function PublicPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-col bg-background">
      <Navbar />
      <main className="flex-1 pt-16">{children}</main>
      <Footer />
    </div>
  )
}
