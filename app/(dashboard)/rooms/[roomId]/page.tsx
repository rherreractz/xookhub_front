// Ruta: app/(dashboard)/rooms/[roomId]/page.tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  Bot,
  Brain,
  Check,
  Copy,
  FileText,
  GraduationCap,
  Info,
  Loader2,
  Send,
  Share2,
  Trash2,
  Upload,
  User,
  Users,
} from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { TooltipProvider } from "@/components/ui/tooltip"

// --------------------------------------------------------------------------- //
// Modelos de datos — espejo campo-a-campo de los schemas Pydantic del backend
// (DocumentRead, FlashcardDueRead, RoomChatResponse). Si el backend cambia,
// este bloque es el único que debería necesitar tocarse.
// --------------------------------------------------------------------------- //

/** Estados reales del pipeline de ingesta (src/documents/models.py). La spec
 *  de UI hablaba de "ready"/"processing", pero el backend expone estos cinco. */
type DocumentStatus =
  | "PENDING"
  | "PROCESSING"
  | "INDEXED"
  | "FAILED"
  | "QUARANTINED";

interface RoomDocument {
  id: string;
  room_id: string;
  title: string;
  status: DocumentStatus;
  created_at: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** El endpoint stateless actual (POST /rooms/{id}/chat) aún no devuelve
   *  citas; el campo queda en el modelo para cuando el backend las emita —
   *  la UI ya lo renderiza si llega. */
  source_reference?: string;
  /** Solo mensajes optimistas que fallaron al enviarse. */
  failed?: boolean;
}

interface DueFlashcard {
  id: string;
  document_id: string;
  room_id: string;
  front: string;
  back: string;
  source_reference: string | null;
  deck_name: string | null;
  next_review: string;
  interval_days: number;
}

interface RoomDeck {
  deck_name: string;
  card_count: number;
}

// Espejo de RoomRead (src/rooms/schemas.py). `my_role` solo viene poblado
// por GET /rooms/{room_id} — el backend lo deja en null en otros
// endpoints (ej. el listado del dashboard) donde no vale la pena el join
// extra.
type RoomRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

interface RoomDetail {
  id: string;
  name: string;
  description: string | null;
  is_public: boolean;
  created_at: string;
  my_role: RoomRole | null;
}

// --------------------------------------------------------------------------- //
// Navegación — sustituye a los Tabs de Radix por el estado de la Sidebar
// --------------------------------------------------------------------------- //

type ActiveView =
  | "chat"
  | "docs"
  | "flashcards"
  | "exams"
  | "community"
  | "details";

const VIEW_LABELS: Record<ActiveView, string> = {
  chat: "Chat IA",
  docs: "Documentos",
  flashcards: "Flashcards",
  exams: "Exámenes",
  community: "Comunidad",
  details: "Detalles",
};

// --------------------------------------------------------------------------- //
// Página
// --------------------------------------------------------------------------- //

export default function RoomPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params.roomId;

  // --- Estado global de la sala, poblado en paralelo al montar ---
  const [documents, setDocuments] = useState<RoomDocument[]>([]);
  const [flashcards, setFlashcards] = useState<DueFlashcard[]>([]);
  const [myRole, setMyRole] = useState<RoomRole | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Vive aquí (no dentro de un componente que pueda desmontarse al navegar
  // entre vistas) para que el historial del chat sobreviva al cambiar de
  // sección en la sidebar — exactamente el mismo motivo por el que antes
  // vivía en WorkspaceTabs y no en ChatWorkspace.
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // Estado de navegación de la nueva arquitectura Sidebar. Reemplaza al
  // `value`/`defaultValue` de los Tabs de Radix.
  const [activeView, setActiveView] = useState<ActiveView>("chat");

  const loadRoomData = useCallback(async () => {
    // Promise.allSettled (no .all): que la caída de UN endpoint no tire
    // toda la vista — cada sección degrada por separado.
    //
    // Nota sobre "historial de chat" de la spec: el endpoint de chat rápido
    // (POST /rooms/{id}/chat) es stateless por diseño — no persiste ni
    // expone historial. El chat arranca vacío por sesión de página; el
    // historial real llegará cuando se conecte el flujo de conversaciones
    // SSE (/rooms/{id}/conversations) en su lugar.
    const [roomResult, docsResult, cardsResult] = await Promise.allSettled([
      apiFetch<RoomDetail>(`/api/v1/rooms/${roomId}`),
      apiFetch<RoomDocument[]>(`/api/v1/rooms/${roomId}/documents`),
      apiFetch<DueFlashcard[]>(`/api/v1/flashcards/due`),
    ]);

    if (roomResult.status === "fulfilled") {
      setMyRole(roomResult.value.my_role);
    }
    if (docsResult.status === "fulfilled") {
      setDocuments(docsResult.value);
    }
    if (cardsResult.status === "fulfilled") {
      // /flashcards/due es global (todas las salas del usuario) — se filtra
      // aquí por sala usando el room_id que cada tarjeta ya trae.
      setFlashcards(cardsResult.value.filter((c) => c.room_id === roomId));
    }

    if (
      roomResult.status === "rejected" &&
      docsResult.status === "rejected" &&
      cardsResult.status === "rejected"
    ) {
      setInitError(
        roomResult.reason instanceof Error
          ? roomResult.reason.message
          : "No se pudo cargar la sala."
      );
    }
  }, [roomId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      await loadRoomData();
      if (!cancelled) setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadRoomData]);

  if (isLoading) {
    return (
      <div className="flex h-[calc(100dvh-65px)] items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (initError) {
    return (
      <div className="flex h-[calc(100dvh-65px)] items-center justify-center px-6">
        <div className="rounded-3xl border border-destructive/30 bg-destructive/10 px-8 py-6 text-center text-sm text-destructive">
          {initError}
        </div>
      </div>
    );
  }

return (
    <TooltipProvider delayDuration={0}>
      <SidebarProvider className="h-[calc(100dvh-65px)] min-h-0 items-start">
        <RoomSidebar
          activeView={activeView}
          setActiveView={setActiveView}
          flashcardsDue={flashcards.length}
          documentsCount={documents.length}
        />

        <SidebarInset className="h-[calc(100dvh-65px)] min-h-0 overflow-hidden">
          <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border px-4">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-2 h-4" />
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbPage>{VIEW_LABELS[activeView]}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </header>

          <main className="min-h-0 flex-1 overflow-hidden">
            {activeView === "docs" ? (
              <DocumentsView
                roomId={roomId}
                documents={documents}
                onDocumentsChanged={loadRoomData}
              />
            ) : null}

            {activeView === "chat" ? (
              <ChatWorkspace
                roomId={roomId}
                messages={messages}
                setMessages={setMessages}
              />
            ) : null}

            {activeView === "flashcards" ? (
              <FlashcardWorkspace
                roomId={roomId}
                documents={documents}
                flashcards={flashcards}
                setFlashcards={setFlashcards}
                onFlashcardsGenerated={loadRoomData}
              />
            ) : null}

            {activeView === "exams" ? <ExamsWorkspace roomId={roomId} /> : null}

            {activeView === "community" ? (
              <CommunityWorkspace roomId={roomId} />
            ) : null}

            {activeView === "details" ? (
              <DetailsView roomId={roomId} myRole={myRole} />
            ) : null}
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}

// --------------------------------------------------------------------------- //
// RoomSidebar — menú lateral que reemplaza a la TabsList de Radix
// --------------------------------------------------------------------------- //

const NAV_ITEMS: { view: ActiveView; label: string; icon: typeof Bot }[] = [
  { view: "chat", label: "Chat IA", icon: Bot },
  { view: "docs", label: "Documentos", icon: FileText },
  { view: "flashcards", label: "Flashcards", icon: Brain },
  { view: "exams", label: "Exámenes", icon: GraduationCap },
  { view: "community", label: "Comunidad", icon: Users },
  { view: "details", label: "Detalles", icon: Info },
];

function RoomSidebar({
  activeView,
  setActiveView,
  flashcardsDue,
  documentsCount,
}: {
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  flashcardsDue: number;
  documentsCount: number;
}) {
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon" className="bg-background z-50">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Bot className="size-4" />
          </div>
          <span className="truncate text-sm font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
            Sala de estudio
          </span>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map(({ view, label, icon: Icon }) => (
                <SidebarMenuItem key={view}>
                  <SidebarMenuButton
                    isActive={activeView === view}
                    tooltip={label}
                    onClick={() => {
                      setActiveView(view);
                      setOpenMobile(false);
                    }}
                  >
                    <Icon />
                    <span>{label}</span>
                  </SidebarMenuButton>
                  {view === "flashcards" && flashcardsDue > 0 ? (
                    <SidebarMenuBadge>{flashcardsDue}</SidebarMenuBadge>
                  ) : null}
                  {view === "docs" && documentsCount > 0 ? (
                    <SidebarMenuBadge>{documentsCount}</SidebarMenuBadge>
                  ) : null}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

// --------------------------------------------------------------------------- //
// DocumentsView — vista "docs" (antes el panel izquierdo fijo de 25%)
// --------------------------------------------------------------------------- //

const STATUS_UI: Record<
  DocumentStatus,
  { label: string; variant: "default" | "secondary" | "destructive" }
> = {
  INDEXED: { label: "Listo", variant: "default" },
  PROCESSING: { label: "Procesando", variant: "secondary" },
  PENDING: { label: "En cola", variant: "secondary" },
  FAILED: { label: "Falló", variant: "destructive" },
  QUARANTINED: { label: "No soportado", variant: "destructive" },
};

function DocumentsView({
  roomId,
  documents,
  onDocumentsChanged,
}: {
  roomId: string;
  documents: RoomDocument[];
  onDocumentsChanged: () => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(
    null
  );
  // Ninguno o el id del documento cuyo borrado está en curso — así solo esa
  // fila muestra el spinner, no toda la lista.
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite re-subir el mismo archivo tras un fallo
    if (!file) return;

    setUploadError(null);
    setIsUploading(true);
    try {
      const formData = new FormData();
      // Nombre de campo "file" — debe coincidir con `file: UploadFile =
      // File(...)` del endpoint FastAPI. NO fijar Content-Type a mano: el
      // navegador lo genera con el boundary correcto de multipart.
      formData.append("file", file);

      await apiFetch(`/api/v1/rooms/${roomId}/documents`, {
        method: "POST",
        body: formData,
      });
      // El backend responde 202 (la ingesta corre en Celery): recargar la
      // lista muestra el documento nuevo con su estado PENDING/PROCESSING.
      await onDocumentsChanged();
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "No se pudo subir el archivo."
      );
    } finally {
      setIsUploading(false);
    }
  }

  async function handleDelete(doc: RoomDocument) {
    // confirm() nativo a propósito: es una acción destructiva que merece
    // una confirmación, pero no vale la pena sumar un componente Dialog
    // completo solo para este único caso.
    const confirmed = window.confirm(
      `¿Eliminar "${doc.title}"? Esto también borra sus flashcards generadas y no se puede deshacer.`
    );
    if (!confirmed) return;

    setDeleteError(null);
    setDeletingId(doc.id);
    try {
      await apiFetch(`/api/v1/documents/${doc.id}`, { method: "DELETE" });
      await onDocumentsChanged();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "No se pudo eliminar el documento."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col gap-6 p-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Documentos</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          El material de esta sala que alimenta al chat y las flashcards.
        </p>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        // Coincide con lo que el backend realmente acepta (ver
        // _resolve_upload en documents/service.py): PDF, DOCX y código
        // fuente — ya no solo PDF.
        accept="application/pdf,.docx,.py,.js,.jsx,.ts,.tsx,.java,.c,.h,.cpp,.hpp,.cs,.go,.rs,.rb,.php,.swift,.kt,.sql,.sh,.json,.yaml,.yml,.html,.css,.scss,.xml,.txt,.md"
        className="hidden"
        onChange={handleFileSelected}
      />
      <button
        type="button"
        disabled={isUploading}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border px-4 py-8 text-center transition-colors",
          "hover:border-primary/50 hover:bg-accent/40",
          "disabled:pointer-events-none disabled:opacity-60"
        )}
      >
        {isUploading ? (
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        ) : (
          <Upload className="size-6 text-muted-foreground" strokeWidth={1.5} />
        )}
        <div className="space-y-0.5">
          <p className="text-sm font-medium">
            {isUploading ? "Subiendo..." : "Subir documento"}
          </p>
          <p className="text-xs text-muted-foreground">
            PDF, Word o código — haz clic para elegir un archivo
          </p>
        </div>
      </button>

      {uploadError ? (
        <p role="alert" className="text-xs text-destructive">
          {uploadError}
        </p>
      ) : null}
      {deleteError ? (
        <p role="alert" className="text-xs text-destructive">
          {deleteError}
        </p>
      ) : null}

      <ScrollArea className="-mx-2 min-h-0 flex-1 px-2">
        {documents.length === 0 ? (
          <p className="px-2 py-4 text-xs text-muted-foreground">
            Aún no hay documentos. Sube el primero para empezar.
          </p>
        ) : (
          <ul className="flex flex-col gap-1 pb-2">
            {documents.map((doc) => (
              <li
                key={doc.id}
                className="group flex items-center gap-2.5 rounded-xl px-2 py-2 hover:bg-accent/40"
              >
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm" title={doc.title}>
                  {doc.title}
                </span>
                <Badge variant={STATUS_UI[doc.status].variant} className="shrink-0">
                  {STATUS_UI[doc.status].label}
                </Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 rounded-full text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive"
                  disabled={deletingId === doc.id}
                  onClick={() => handleDelete(doc)}
                >
                  {deletingId === doc.id ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Trash2 />
                  )}
                  <span className="sr-only">Eliminar {doc.title}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </div>
  );
}

// --------------------------------------------------------------------------- //
// DetailsView — vista "details" (antes la pestaña Detalles, ahora también
// hogar de la UI de "Compartir Sala" que vivía en el header de Documentos)
// --------------------------------------------------------------------------- //

function DetailsView({
  roomId,
  myRole,
}: {
  roomId: string;
  myRole: RoomRole | null;
}) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-10">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Detalles</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Información y administración de esta sala.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border p-4">
        <div>
          <p className="text-sm font-medium">Invitar miembros</p>
          <p className="text-xs text-muted-foreground">
            Genera un código de acceso para que otros se unan a esta sala.
          </p>
        </div>
        <ShareRoomButton roomId={roomId} myRole={myRole} />
      </div>
    </div>
  );
}

function ShareRoomButton({
  roomId,
  myRole,
}: {
  roomId: string;
  myRole: RoomRole | null;
}) {
  const [open, setOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Ahora que GET /rooms/{room_id} expone my_role, ya no hace falta
  // dejar el botón visible para todos "por si acaso" — se oculta por
  // completo salvo que el solicitante sea OWNER (el backend igual lo
  // exige del lado del servidor; esto es solo para no ofrecer una acción
  // que sabemos que va a fallar).
  if (myRole !== "OWNER") {
    return null;
  }

  async function handleOpen() {
    setOpen(true);
    setError(null);
    setCopied(false);
    setIsGenerating(true);
    try {
      const result = await apiFetch<{ join_code: string }>(
        `/api/v1/rooms/${roomId}/invite-code`,
        { method: "POST" }
      );
      setCode(result.join_code);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo generar el código."
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCopy() {
    if (!code) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="shrink-0 rounded-full"
        onClick={handleOpen}
      >
        <Share2 className="size-4" />
        Compartir sala
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-3xl bg-popover">
          <DialogHeader>
            <DialogTitle>Comparte esta sala</DialogTitle>
            <DialogDescription>
              Cualquiera con este código puede unirse como miembro. Generar
              uno nuevo invalida el anterior.
            </DialogDescription>
          </DialogHeader>

          {isGenerating ? (
            <div className="flex justify-center py-6">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : code ? (
            <div className="flex items-center gap-2 rounded-full border border-border bg-muted py-2 pr-2 pl-5">
              <span className="flex-1 text-center text-lg font-semibold tracking-[0.3em]">
                {code}
              </span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="shrink-0 rounded-full"
                onClick={handleCopy}
              >
                {copied ? <Check className="text-primary" /> : <Copy />}
                <span className="sr-only">Copiar código</span>
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// --------------------------------------------------------------------------- //
// ChatWorkspace — chat RAG con envío optimista
// --------------------------------------------------------------------------- //

function ChatWorkspace({
  roomId,
  messages,
  setMessages,
}: {
  roomId: string;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
}) {
  const [draft, setDraft] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll al fondo con cada mensaje nuevo o al aparecer el indicador
  // de "escribiendo" — el sentinel invisible evita medir alturas a mano.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isTyping]);

  async function handleSend() {
    const text = draft.trim();
    if (!text || isTyping) return;

    const optimisticId = crypto.randomUUID();
    // Optimista: el mensaje del usuario aparece de inmediato…
    setMessages((prev) => [
      ...prev,
      { id: optimisticId, role: "user", content: text },
    ]);
    setDraft("");
    setIsTyping(true);

    try {
      // Contrato real del backend: { "query": ... } (RoomChatRequest) — la
      // spec de UI decía { "message": ... }, pero eso daría 422.
      const data = await apiFetch<{ response: string }>(
        `/api/v1/rooms/${roomId}/chat`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: text }),
        }
      );
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", content: data.response },
      ]);
    } catch (err) {
      // …y si el envío falla, se marca en lugar de desaparecer en silencio.
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticId ? { ...m, failed: true } : m))
      );
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            err instanceof Error
              ? `No pude responder: ${err.message}`
              : "No pude responder. Intenta de nuevo.",
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <ScrollArea className="flex-1 px-6 py-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-6">
          {messages.length === 0 ? (
            <div className="py-16 text-center">
              <Bot className="mx-auto size-8 text-muted-foreground" strokeWidth={1.5} />
              <p className="mt-3 text-sm text-muted-foreground">
                Pregúntale lo que quieras sobre los documentos de esta sala.
              </p>
            </div>
          ) : (
            messages.map((message) => (
              <ChatBubble key={message.id} message={message} />
            ))
          )}

          {isTyping ? <TypingIndicator /> : null}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* Input flotante estilo Gemini: píldora + sombra suave. */}
      <div className="px-6 pb-6">
        <div className="mx-auto flex max-w-2xl items-center gap-2 rounded-full border border-border bg-card px-3 py-2 shadow-lg shadow-black/20">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Pregúntale a XookHub sobre esta sala..."
            className="flex-1 rounded-full border-none bg-transparent shadow-none focus-visible:ring-0"
            disabled={isTyping}
          />
          <Button
            type="button"
            size="icon-sm"
            className="rounded-full"
            onClick={handleSend}
            disabled={!draft.trim() || isTyping}
          >
            {isTyping ? <Loader2 className="animate-spin" /> : <Send />}
            <span className="sr-only">Enviar</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  return (
    <div className={cn("flex gap-3", isUser && "flex-row-reverse")}>
      <Avatar className="shrink-0">
        <AvatarFallback
          className={cn(isUser ? "bg-secondary" : "bg-primary/15 text-primary")}
        >
          {isUser ? <User className="size-4" /> : <Bot className="size-4" />}
        </AvatarFallback>
      </Avatar>

      <div className={cn("flex max-w-[80%] flex-col gap-1", isUser && "items-end")}>
        <div
          className={cn(
            "rounded-3xl px-4 py-3 text-sm leading-relaxed",
            isUser
              ? "rounded-tr-md bg-secondary text-secondary-foreground"
              : "rounded-tl-md bg-card text-card-foreground",
            message.failed && "opacity-60"
          )}
        >
          {message.content}
        </div>

        {message.failed ? (
          <span className="px-2 text-xs text-destructive">No se pudo enviar</span>
        ) : null}

        {message.source_reference ? (
          <span className="px-2 text-xs text-muted-foreground">
            Fuente: {message.source_reference}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-3">
      <Avatar className="shrink-0">
        <AvatarFallback className="bg-primary/15 text-primary">
          <Bot className="size-4" />
        </AvatarFallback>
      </Avatar>
      <div className="flex gap-1 rounded-3xl rounded-tl-md bg-card px-4 py-3.5">
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:0ms]" />
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:150ms]" />
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:300ms]" />
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- //
// CommunityWorkspace — chat grupal humano-a-humano vía Supabase Realtime
// --------------------------------------------------------------------------- //

interface GroupMessageItem {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  author_name: string | null;
}

function CommunityWorkspace({ roomId }: { roomId: string }) {
  const [messages, setMessages] = useState<GroupMessageItem[]>([]);
  const [draft, setDraft] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  // Historia + suscripción en tiempo real, ambas al montar la pestaña.
  useEffect(() => {
    let cancelled = false;

    apiFetch<GroupMessageItem[]>(`/api/v1/rooms/${roomId}/group-chat`)
      .then((data) => {
        if (!cancelled) setMessages(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "No se pudo cargar el chat."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    // Broadcast, NO postgres_changes: group_messages vive en nuestro
    // Postgres, no en el de Supabase, así que postgres_changes no puede
    // "ver" sus inserts — ver la nota en RoomService.broadcast_group_message
    // del backend. El backend publica en este mismo canal justo después
    // de confirmar el guardado (commit) del mensaje.
    const supabase = createClient();
    const channel = supabase
      .channel(`room:${roomId}:community`)
      .on("broadcast", { event: "new-message" }, (payload) => {
        const incoming = payload.payload as GroupMessageItem;
        setMessages((prev) => {
          // Evita duplicar el mensaje si este mismo cliente lo acaba de
          // enviar (ya lo agregó de forma optimista en handleSend).
          if (prev.some((m) => m.id === incoming.id)) return prev;
          return [...prev, incoming];
        });
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  async function handleSend() {
    const text = draft.trim();
    if (!text || isSending) return;

    setIsSending(true);
    setError(null);
    try {
      const message = await apiFetch<GroupMessageItem>(
        `/api/v1/rooms/${roomId}/group-chat`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message]
      );
      setDraft("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo enviar el mensaje."
      );
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <ScrollArea className="flex-1 px-6 py-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-6">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : messages.length === 0 ? (
            <div className="py-16 text-center">
              <Users
                className="mx-auto size-8 text-muted-foreground"
                strokeWidth={1.5}
              />
              <p className="mt-3 text-sm text-muted-foreground">
                Todavía no hay mensajes. Sé el primero en saludar.
              </p>
            </div>
          ) : (
            messages.map((message) => (
              <div key={message.id} className="flex gap-3">
                <Avatar className="shrink-0">
                  <AvatarFallback className="bg-secondary">
                    {(message.author_name || "?").slice(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex max-w-[80%] flex-col gap-1">
                  <span className="px-2 text-xs font-medium text-muted-foreground">
                    {message.author_name || "Alguien"}
                  </span>
                  <div className="rounded-3xl rounded-tl-md bg-card px-4 py-3 text-sm leading-relaxed">
                    {message.content}
                  </div>
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {error ? (
        <p role="alert" className="px-6 pb-2 text-center text-xs text-destructive">
          {error}
        </p>
      ) : null}

      <div className="px-6 pb-6">
        <div className="mx-auto flex max-w-2xl items-center gap-2 rounded-full border border-border bg-card px-3 py-2 shadow-lg shadow-black/20">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Escribe algo para la comunidad de esta sala..."
            className="flex-1 rounded-full border-none bg-transparent shadow-none focus-visible:ring-0"
            disabled={isSending}
          />
          <Button
            type="button"
            size="icon-sm"
            className="rounded-full"
            onClick={handleSend}
            disabled={!draft.trim() || isSending}
          >
            {isSending ? <Loader2 className="animate-spin" /> : <Send />}
            <span className="sr-only">Enviar</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- //
// ExamsWorkspace — generación por Celery + interfaz estilo Typeform
// --------------------------------------------------------------------------- //

interface ExamQuestionItem {
  id: string;
  position: number;
  prompt: string;
  options: string[];
}

interface ExamDetailData {
  id: string;
  status: "PENDING" | "READY" | "FAILED";
  title: string | null;
  questions: ExamQuestionItem[];
}

interface GradedAnswer {
  question_id: string;
  prompt: string;
  options: string[];
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string | null;
}

interface AttemptResultData {
  attempt_id: string;
  score: number;
  total_questions: number;
  correct_count: number;
  breakdown: GradedAnswer[];
}

function ExamsWorkspace({ roomId }: { roomId: string }) {
  const [exam, setExam] = useState<ExamDetailData | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [result, setResult] = useState<AttemptResultData | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluateError, setEvaluateError] = useState<string | null>(null);

  // Mientras el examen está PENDING (generándose vía Celery), sondea cada
  // 3s — mismo patrón que la ingesta de documentos, sin necesitar
  // WebSockets solo para esto.
  useEffect(() => {
    if (!exam || exam.status !== "PENDING") return;
    const interval = setInterval(async () => {
      try {
        const updated = await apiFetch<ExamDetailData>(`/api/v1/exams/${exam.id}`);
        setExam(updated);
      } catch {
        // Un fallo de sondeo puntual no es fatal — se reintenta en el
        // próximo tick.
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [exam]);

  async function handleGenerate() {
    setGenerateError(null);
    setIsGenerating(true);
    setResult(null);
    setAnswers({});
    setQuestionIndex(0);
    try {
      const created = await apiFetch<ExamDetailData>(
        `/api/v1/rooms/${roomId}/exams/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ num_questions: 10 }),
        }
      );
      setExam(created);
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : "No se pudo generar el examen."
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleEvaluate() {
    if (!exam || isEvaluating) return;
    setEvaluateError(null);
    setIsEvaluating(true);
    try {
      const attempt = await apiFetch<{ id: string }>(
        `/api/v1/exams/${exam.id}/attempts`,
        { method: "POST" }
      );
      // Una llamada por pregunta respondida — el backend ya soporta esto
      // (permite retomar/corregir antes de enviar), así que se reutiliza
      // tal cual en vez de inventar un endpoint de envío masivo.
      await Promise.all(
        Object.entries(answers).map(([questionId, selectedIndex]) =>
          apiFetch(`/api/v1/attempts/${attempt.id}/answers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question_id: questionId,
              selected_index: selectedIndex,
            }),
          })
        )
      );
      const graded = await apiFetch<AttemptResultData>(
        `/api/v1/attempts/${attempt.id}/submit`,
        { method: "POST" }
      );
      setResult(graded);
    } catch (err) {
      setEvaluateError(
        err instanceof Error ? err.message : "No se pudo evaluar el examen."
      );
    } finally {
      setIsEvaluating(false);
    }
  }

  // --- Estado 1: sin examen todavía ---
  if (!exam) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="flex size-16 items-center justify-center rounded-full bg-primary/10">
          <GraduationCap className="size-8 text-primary" strokeWidth={1.5} />
        </div>
        <div className="space-y-1">
          <p className="text-base font-medium">Todavía no hay un examen</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            Se genera a partir de todos los documentos indexados en esta sala.
          </p>
        </div>
        <Button
          size="lg"
          className="rounded-full"
          onClick={handleGenerate}
          disabled={isGenerating}
        >
          {isGenerating ? <Loader2 className="animate-spin" /> : <GraduationCap />}
          {isGenerating ? "Solicitando..." : "Generar Examen con IA"}
        </Button>
        {generateError ? (
          <p role="alert" className="max-w-xs text-xs text-destructive">
            {generateError}
          </p>
        ) : null}
      </div>
    );
  }

  // --- Estado 2: generándose en Celery ---
  if (exam.status === "PENDING") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Analizando los documentos de la sala y generando preguntas...
        </p>
      </div>
    );
  }

  // --- Estado 3: la generación falló ---
  if (exam.status === "FAILED") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-destructive">
          No se pudo generar el examen. Intenta de nuevo.
        </p>
        <Button
          className="rounded-full"
          onClick={handleGenerate}
          disabled={isGenerating}
        >
          {isGenerating ? <Loader2 className="animate-spin" /> : null}
          Reintentar
        </Button>
      </div>
    );
  }

  // --- Estado 4: evaluado — muestra el desglose ---
  if (result) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-10">
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-2 py-8 text-center">
            <p className="text-4xl font-semibold">{result.score.toFixed(0)}%</p>
            <p className="text-sm text-muted-foreground">
              {result.correct_count} de {result.total_questions} correctas
            </p>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-3">
          {result.breakdown.map((item, i) => (
            <Card
              key={item.question_id}
              className={cn(
                "rounded-2xl border-l-4 p-4",
                item.is_correct ? "border-l-primary" : "border-l-destructive"
              )}
            >
              <p className="text-sm font-medium">
                {i + 1}. {item.prompt}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Tu respuesta:{" "}
                {item.selected_index !== null
                  ? item.options[item.selected_index]
                  : "(sin responder)"}
                {!item.is_correct && (
                  <> · Correcta: {item.options[item.correct_index]}</>
                )}
              </p>
              {item.explanation ? (
                <p className="mt-1 text-xs text-muted-foreground italic">
                  {item.explanation}
                </p>
              ) : null}
            </Card>
          ))}
        </div>

        <Button
          variant="secondary"
          className="rounded-full"
          onClick={handleGenerate}
          disabled={isGenerating}
        >
          {isGenerating ? <Loader2 className="animate-spin" /> : <GraduationCap />}
          Generar otro examen
        </Button>
      </div>
    );
  }

  // --- Estado 5: tomando el examen, una pregunta a la vez (Typeform) ---
  const question = exam.questions[questionIndex];
  const totalQuestions = exam.questions.length;
  const answeredCount = Object.keys(answers).length;
  const isLastQuestion = questionIndex === totalQuestions - 1;

  return (
    <div className="mx-auto flex h-full max-w-xl flex-col justify-center gap-8 px-6 py-10">
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${((questionIndex + 1) / totalQuestions) * 100}%` }}
          />
        </div>
        <span className="shrink-0 text-xs text-muted-foreground">
          {questionIndex + 1} / {totalQuestions}
        </span>
      </div>

      <p className="text-center text-xl font-medium text-balance">
        {question.prompt}
      </p>

      <div className="flex flex-col gap-3">
        {question.options.map((option, i) => (
          <button
            key={i}
            type="button"
            onClick={() =>
              setAnswers((prev) => ({ ...prev, [question.id]: i }))
            }
            className={cn(
              "rounded-full border px-5 py-3 text-left text-sm transition-colors",
              answers[question.id] === i
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border bg-card hover:border-primary/40"
            )}
          >
            {option}
          </button>
        ))}
      </div>

      {evaluateError ? (
        <p role="alert" className="text-center text-xs text-destructive">
          {evaluateError}
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="ghost"
          className="rounded-full"
          disabled={questionIndex === 0}
          onClick={() => setQuestionIndex((i) => Math.max(0, i - 1))}
        >
          Anterior
        </Button>

        {isLastQuestion ? (
          <Button
            type="button"
            className="rounded-full"
            disabled={answeredCount < totalQuestions || isEvaluating}
            onClick={handleEvaluate}
          >
            {isEvaluating ? <Loader2 className="animate-spin" /> : null}
            Evaluar
          </Button>
        ) : (
          <Button
            type="button"
            className="rounded-full"
            disabled={answers[question.id] === undefined}
            onClick={() => setQuestionIndex((i) => Math.min(totalQuestions - 1, i + 1))}
          >
            Siguiente
          </Button>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- //
// FlashcardWorkspace — motor de repaso SM-2
// --------------------------------------------------------------------------- //

/** Mapeo de los 3 botones a la escala SM-2 (0–5) del backend ({ "grade" }):
 *  Difícil=2 (fallo → el intervalo se reinicia), Bien=4, Fácil=5. */
const GRADE_BY_LABEL = { Difícil: 2, Bien: 4, Fácil: 5 } as const;

function FlashcardWorkspace({
  roomId,
  documents,
  flashcards,
  setFlashcards,
  onFlashcardsGenerated,
}: {
  roomId: string;
  documents: RoomDocument[];
  flashcards: DueFlashcard[];
  setFlashcards: React.Dispatch<React.SetStateAction<DueFlashcard[]>>;
  onFlashcardsGenerated: () => Promise<void>;
}) {
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // null = mostrando la cuadrícula de Mazos; un string = estudiando ese
  // mazo en modo SM-2.
  const [selectedDeck, setSelectedDeck] = useState<string | null>(null);
  const [decks, setDecks] = useState<RoomDeck[]>([]);
  const [isLoadingDecks, setIsLoadingDecks] = useState(true);
  const [decksError, setDecksError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadDecks() {
      setIsLoadingDecks(true);
      try {
        const data = await apiFetch<RoomDeck[]>(
          `/api/v1/rooms/${roomId}/flashcards/decks`
        );
        if (!cancelled) setDecks(data);
      } catch (err) {
        if (!cancelled) {
          setDecksError(
            err instanceof Error ? err.message : "No se pudieron cargar los mazos."
          );
        }
      } finally {
        if (!cancelled) setIsLoadingDecks(false);
      }
    }

    loadDecks();
    return () => {
      cancelled = true;
    };
  }, [roomId, flashcards.length]);

  // El estudio SM-2 solo ve las tarjetas del mazo elegido — mismo patrón
  // que ya filtra `flashcards` (fetch global) por room_id en el padre.
  const deckFlashcards = selectedDeck
    ? flashcards.filter((c) => (c.deck_name || "Sin nombre") === selectedDeck)
    : flashcards;

  const current = deckFlashcards[0];
  const readyDocuments = documents.filter((d) => d.status === "INDEXED");

  async function handleGenerate() {
    if (isGenerating) return;
    setGenerateError(null);

    if (readyDocuments.length === 0) {
      setGenerateError(
        "Todavía no hay documentos listos en esta sala — sube o espera a que termine de procesarse al menos uno."
      );
      return;
    }

    setIsGenerating(true);
    try {
      // No existe un endpoint "generar para toda la sala" — el real es por
      // documento (POST /documents/{id}/flashcards/generate, ver
      // GenerationService.generate_flashcards en el backend). Una sala
      // puede tener varios documentos, así que se dispara para cada uno
      // listo; Promise.allSettled evita que un documento fallido bloquee
      // a los demás.
      const results = await Promise.allSettled(
        readyDocuments.map((doc) =>
          apiFetch(`/api/v1/documents/${doc.id}/flashcards/generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ count: 10 }),
          })
        )
      );

      const allFailed = results.every((r) => r.status === "rejected");
      if (allFailed) {
        const firstError = results[0] as PromiseRejectedResult;
        throw firstError.reason instanceof Error
          ? firstError.reason
          : new Error("No se pudieron generar las flashcards.");
      }

      // Repuebla el estado local desde /flashcards/due (mismo fetch que la
      // carga inicial de la sala) para que la primera tarjeta nueva
      // aparezca sin recargar la página.
      await onFlashcardsGenerated();
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : "No se pudieron generar las flashcards."
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleGrade(label: keyof typeof GRADE_BY_LABEL) {
    if (!current || isSubmitting) return;
    setReviewError(null);
    setIsSubmitting(true);
    try {
      // Contrato real: { "grade": 0–5 } (FlashcardReviewRequest) — la spec
      // decía { "quality" }, pero el backend valida `grade`.
      await apiFetch(`/api/v1/flashcards/${current.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grade: GRADE_BY_LABEL[label] }),
      });
      // Solo se retira la tarjeta cuando el backend confirmó la review —
      // así una review fallida no "pierde" la tarjeta de la sesión.
      setFlashcards((prev) => prev.filter((c) => c.id !== current.id));
      setIsFlipped(false);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : "No se pudo guardar tu repaso."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  // Sin ninguna tarjeta en toda la sala — ofrece generar (estado original).
  if (flashcards.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="flex size-16 items-center justify-center rounded-full bg-primary/10">
          <Brain className="size-8 text-primary" strokeWidth={1.5} />
        </div>

        <div className="space-y-1">
          <p className="text-base font-medium">Todavía no tienes flashcards</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            Genera un lote a partir de los documentos ya indexados en esta
            sala.
          </p>
        </div>

        <Button
          size="lg"
          className="rounded-full"
          onClick={handleGenerate}
          disabled={isGenerating}
        >
          {isGenerating ? <Loader2 className="animate-spin" /> : <Brain />}
          {isGenerating ? "Analizando documentos..." : "Generar Flashcards con IA"}
        </Button>

        {generateError ? (
          <p role="alert" className="max-w-xs text-xs text-destructive">
            {generateError}
          </p>
        ) : null}
      </div>
    );
  }

  // Cuadrícula de "Mazos" — la vista por defecto antes de estudiar uno.
  if (selectedDeck === null) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-10">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Mazos</h2>
            <p className="text-sm text-muted-foreground">
              Elige un mazo para empezar a estudiar.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0 rounded-full"
            onClick={handleGenerate}
            disabled={isGenerating}
          >
            {isGenerating ? <Loader2 className="animate-spin" /> : <Brain />}
            {isGenerating ? "Generando..." : "Generar más"}
          </Button>
        </div>

        {isLoadingDecks ? (
          <div className="flex justify-center py-10">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : decksError ? (
          <p className="text-sm text-destructive">{decksError}</p>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {decks.map((deck) => {
              const dueInDeck = flashcards.filter(
                (c) => (c.deck_name || "Sin nombre") === deck.deck_name
              ).length;
              return (
                <Card
                  key={deck.deck_name}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedDeck(deck.deck_name)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedDeck(deck.deck_name);
                    }
                  }}
                  className="cursor-pointer rounded-3xl p-5 transition-colors hover:border-primary/40"
                >
                  <CardContent className="flex flex-col gap-2 p-0">
                    <div className="flex size-10 items-center justify-center rounded-full bg-primary/10">
                      <Brain className="size-5 text-primary" />
                    </div>
                    <p className="truncate font-medium">{deck.deck_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {deck.card_count} tarjeta{deck.card_count === 1 ? "" : "s"}
                      {dueInDeck > 0
                        ? ` · ${dueInDeck} pendiente${dueInDeck === 1 ? "" : "s"}`
                        : ""}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {generateError ? (
          <p role="alert" className="text-xs text-destructive">
            {generateError}
          </p>
        ) : null}
      </div>
    );
  }

  const backToDecks = (
    <button
      type="button"
      onClick={() => setSelectedDeck(null)}
      className="text-xs text-muted-foreground hover:text-foreground"
    >
      ← Volver a mazos
    </button>
  );

  // Dentro de un mazo, pero sin tarjetas pendientes en este momento.
  if (!current) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        {backToDecks}
        <Brain className="size-8 text-muted-foreground" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">
          No tienes tarjetas pendientes en &quot;{selectedDeck}&quot; por ahora.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 px-6 py-10">
      {backToDecks}

      <Card
        role="button"
        tabIndex={0}
        aria-pressed={isFlipped}
        onClick={() => setIsFlipped((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsFlipped((v) => !v);
          }
        }}
        className={cn(
          "flex min-h-72 w-full max-w-xl cursor-pointer flex-col items-center justify-center rounded-[2rem] p-10 text-center transition-colors",
          "hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
        )}
      >
        <CardContent className="flex flex-col items-center gap-4 p-0">
          <Badge variant="secondary">{isFlipped ? "Respuesta" : "Pregunta"}</Badge>
          <p className="text-xl font-medium text-balance">
            {isFlipped ? current.back : current.front}
          </p>
          {isFlipped && current.source_reference ? (
            <p className="text-xs text-muted-foreground">
              Fuente: {current.source_reference}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {isFlipped ? (
        <div className="flex flex-col items-center gap-3">
          <div className="flex gap-3">
            {(Object.keys(GRADE_BY_LABEL) as (keyof typeof GRADE_BY_LABEL)[]).map(
              (label) => (
                <Button
                  key={label}
                  variant={label === "Fácil" ? "default" : "secondary"}
                  className="rounded-full"
                  disabled={isSubmitting}
                  onClick={() => handleGrade(label)}
                >
                  {isSubmitting ? <Loader2 className="animate-spin" /> : null}
                  {label}
                </Button>
              )
            )}
          </div>
          {reviewError ? (
            <p role="alert" className="text-xs text-destructive">
              {reviewError}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Haz clic en la tarjeta para ver la respuesta ·{" "}
          {deckFlashcards.length} pendiente{deckFlashcards.length === 1 ? "" : "s"}
        </p>
      )}
    </div>
  );
}