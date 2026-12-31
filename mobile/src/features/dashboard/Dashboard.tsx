import { useSession } from "../../core/session";
import { allowed } from "../../core/domain";
import { Message } from "../../components/ui";
import DashboardView from "./DashboardView";

export default function Dashboard() {
  const { user } = useSession();
  if (!user || !allowed(user, "dashboard"))
    return (
      <Message text="Dashboard tidak diaktifkan untuk akun ini. Gunakan menu sesuai kewenangan Anda." />
    );
  return <DashboardView />;
}
