import { useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/use-auth";

const roleLabel = { admin: "Admin", editor: "Editor", leitor: "Leitor" } as const;

export function AppHeader() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b bg-background/95 px-3 backdrop-blur">
      <SidebarTrigger />
      {user?.demo && <Badge className="bg-accent text-accent-foreground hover:bg-accent">Modo demonstração</Badge>}
      <div className="ml-auto flex min-w-0 items-center gap-3">
        <div className="min-w-0 text-right leading-tight">
          <div className="truncate text-sm font-medium">{user?.email}</div>
          {user && <div className="text-xs text-muted-foreground">{roleLabel[user.role]}</div>}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Sair"
          onClick={async () => {
            await signOut();
            void navigate({ to: "/login" });
          }}
        >
          <LogOut className="size-4" />
        </Button>
      </div>
    </header>
  );
}
