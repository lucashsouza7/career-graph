"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

type AssistantTab = "recruiter" | "coach";
type CoachSubTab = "chat" | "profile";
type WorkspaceKind = "career_chat" | "profile_coach";
type TargetLanguage = "auto" | "en" | "pt-BR" | "es";

interface CitedFactPreview {
  id: string;
  category?: string;
  content: string;
}

interface AttachmentPreview {
  filename: string;
  mime_type?: string | null;
  kind?: string | null;
  size_bytes?: number | null;
}

interface PendingAttachment {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  data_base64: string;
  is_image: boolean;
  preview_url?: string;
}

interface ChatMessageItem {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  mode?: string | null;
  content: string;
  cited_fact_ids?: string[];
  cited_facts_preview?: CitedFactPreview[];
  attachments_preview?: AttachmentPreview[];
  detected_intent?: string | null;
  suggested_job_text?: string | null;
  suggested_job_title?: string | null;
  suggested_company?: string | null;
  linked_job_id?: string | null;
  linked_batch_id?: string | null;
  created_at: string;
}

interface ChatSessionSummary {
  id: string;
  workspace: WorkspaceKind;
  title: string;
  platform?: string | null;
  profile_source_filename?: string | null;
  created_at: string;
  updated_at: string;
}

interface ChatSessionDetail extends ChatSessionSummary {
  profile_source_text?: string | null;
  messages: ChatMessageItem[];
}

interface LaunchTailorResponse {
  job_id: string;
  batch_id: string;
  status: string;
  redirect_url: string;
}

interface MasterExperienceItem {
  role?: string;
  title?: string;
  company?: string;
  location?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  summary?: string | null;
  highlights?: string[];
  bullets?: string[];
}

interface MasterEducationItem {
  degree?: string;
  field?: string | null;
  institution?: string;
  school?: string;
  start_date?: string | null;
  end_date?: string | null;
  dates?: string | null;
}

interface MasterCourseItem {
  name?: string;
  title?: string;
  issuer?: string | null;
  provider?: string | null;
  date?: string | null;
  year?: string | null;
}

interface MasterProfileData {
  headline: string;
  summary: string;
  experiences: MasterExperienceItem[];
  education: MasterEducationItem[];
  courses_certifications: MasterCourseItem[];
  skills: string[];
  languages: string[];
  updated_at?: string | null;
  last_synced_at?: string | null;
}

const MAX_ATTACHMENTS = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_DOC_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const ALLOWED_DOC_EXTENSIONS = [".pdf", ".docx", ".md", ".txt"];

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read file."));
      }
    };
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function normalizeMasterProfile(raw: unknown): MasterProfileData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const root = raw as Record<string, unknown>;
  const source =
    root.profile && typeof root.profile === "object" && !Array.isArray(root.profile)
      ? (root.profile as Record<string, unknown>)
      : root.master_profile &&
          typeof root.master_profile === "object" &&
          !Array.isArray(root.master_profile)
        ? (root.master_profile as Record<string, unknown>)
        : root;

  const headline = typeof source.headline === "string" ? source.headline.trim() : "";
  const summary = typeof source.summary === "string" ? source.summary.trim() : "";
  const experiences = Array.isArray(source.experiences)
    ? (source.experiences as MasterExperienceItem[])
    : [];
  const education = Array.isArray(source.education)
    ? (source.education as MasterEducationItem[])
    : [];
  const rawCourses =
    source.courses_certifications ?? source.certifications ?? source.courses;
  const courses_certifications = Array.isArray(rawCourses)
    ? (rawCourses as MasterCourseItem[])
    : [];
  const skills = Array.isArray(source.skills)
    ? source.skills.map((item) => String(item)).filter(Boolean)
    : [];
  const languages = Array.isArray(source.languages)
    ? source.languages.map((item) => String(item)).filter(Boolean)
    : [];

  const updatedAt =
    (typeof root.updated_at === "string" ? root.updated_at : null) ??
    (typeof source.updated_at === "string" ? source.updated_at : null) ??
    (typeof root.last_synced_at === "string" ? root.last_synced_at : null) ??
    (typeof source.last_synced_at === "string" ? source.last_synced_at : null);

  const hasContent =
    Boolean(headline) ||
    Boolean(summary) ||
    experiences.length > 0 ||
    education.length > 0 ||
    courses_certifications.length > 0 ||
    skills.length > 0 ||
    languages.length > 0;

  if (!hasContent) {
    return null;
  }

  return {
    headline,
    summary,
    experiences,
    education,
    courses_certifications,
    skills,
    languages,
    updated_at: updatedAt,
    last_synced_at: updatedAt,
  };
}

export function CareerAssistantWorkspace() {
  const { locale, t } = useI18n();
  const { notify } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialTab: AssistantTab =
    searchParams.get("tab") === "coach" ? "coach" : "recruiter";
  const initialPrompt = searchParams.get("prompt") || "";

  const [activeTab, setActiveTab] = useState<AssistantTab>(initialTab);
  const workspace: WorkspaceKind =
    activeTab === "coach" ? "profile_coach" : "career_chat";

  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsErrorKey, setSessionsErrorKey] =
    useState<TranslationKey | null>(null);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<ChatSessionDetail | null>(
    null,
  );
  const [messagesLoading, setMessagesLoading] = useState(false);

  const [creatingThread, setCreatingThread] = useState(false);
  const [mobileThreadsOpen, setMobileThreadsOpen] = useState(false);

  // Shared language & launch-tailor state
  const [targetLanguage, setTargetLanguage] = useState<TargetLanguage>("auto");
  const [launchingMessageId, setLaunchingMessageId] = useState<string | null>(
    null,
  );
  const [lastLaunched, setLastLaunched] = useState<LaunchTailorResponse | null>(
    null,
  );

  // Profile Coach controls (zero fixed platform list)
  const [coachSubTab, setCoachSubTab] = useState<CoachSubTab>("chat");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [uploadingProfile, setUploadingProfile] = useState(false);
  const profileFileInputRef = useRef<HTMLInputElement | null>(null);

  // My Consolidated Profile sub-tab state
  const [masterProfile, setMasterProfile] = useState<MasterProfileData | null>(
    null,
  );
  const [masterProfileLoading, setMasterProfileLoading] = useState(false);
  const [masterProfileSyncing, setMasterProfileSyncing] = useState(false);
  const [masterProfileErrorKey, setMasterProfileErrorKey] =
    useState<TranslationKey | null>(null);
  const [copiedSectionId, setCopiedSectionId] = useState<string | null>(null);

  // Shared composer & attachments state
  const [promptText, setPromptText] = useState(initialPrompt);
  const [pendingAttachments, setPendingAttachments] = useState<
    PendingAttachment[]
  >([]);
  const [optimisticUserMessage, setOptimisticUserMessage] =
    useState<ChatMessageItem | null>(null);
  const [sending, setSending] = useState(false);
  const [actionErrorKey, setActionErrorKey] = useState<TranslationKey | null>(
    null,
  );
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  const composerFileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const skipAutoSelectNextSessionRef = useRef(
    searchParams.get("new") === "1",
  );

  // Sync URL query params (?tab=coach|recruiter & ?prompt=... & ?new=1)
  const urlTabParam = searchParams.get("tab");
  const urlPromptParam = searchParams.get("prompt");
  const urlNewParam = searchParams.get("new");

  useEffect(() => {
    if (urlTabParam === "coach") {
      setActiveTab("coach");
    } else if (urlTabParam === "recruiter") {
      setActiveTab("recruiter");
    }
  }, [urlTabParam]);

  useEffect(() => {
    if (urlPromptParam) {
      if (urlTabParam === "coach") {
        setActiveTab("coach");
        setCoachSubTab("chat");
      }
      if (urlNewParam === "1") {
        skipAutoSelectNextSessionRef.current = true;
        setActiveSessionId(null);
        setActiveSession(null);
      }
      setPromptText(urlPromptParam);
      const cleanTab = urlTabParam === "coach" ? "coach" : "recruiter";
      router.replace(`/chat?tab=${cleanTab}`, { scroll: false });
    }
  }, [urlPromptParam, urlTabParam, urlNewParam, router]);

  const loadSessions = useCallback(async (ws: WorkspaceKind) => {
    setSessionsLoading(true);
    setSessionsErrorKey(null);
    try {
      const response = await fetch(
        `/api/backend/api/v1/chat/sessions?workspace=${ws}`,
        { method: "GET", cache: "no-store" },
      );
      if (!response.ok) {
        setSessionsErrorKey("assistant.threadsLoadError");
        setSessions([]);
        setActiveSessionId(null);
        setActiveSession(null);
        return;
      }
      const data = (await response.json()) as {
        sessions?: ChatSessionSummary[];
      };
      const list = Array.isArray(data.sessions) ? data.sessions : [];
      setSessions(list);
      if (skipAutoSelectNextSessionRef.current) {
        skipAutoSelectNextSessionRef.current = false;
        setActiveSessionId(null);
        setActiveSession(null);
      } else if (list.length > 0) {
        setActiveSessionId((prev) =>
          prev && list.some((item) => item.id === prev) ? prev : list[0].id,
        );
      } else {
        setActiveSessionId(null);
        setActiveSession(null);
      }
    } catch {
      setSessionsErrorKey("assistant.threadsLoadError");
      setSessions([]);
      setActiveSessionId(null);
      setActiveSession(null);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  const loadSessionDetail = useCallback(async (sessionId: string) => {
    setMessagesLoading(true);
    setActionErrorKey(null);
    try {
      const response = await fetch(
        `/api/backend/api/v1/chat/sessions/${sessionId}`,
        { method: "GET", cache: "no-store" },
      );
      if (!response.ok) {
        setActionErrorKey("assistant.messagesLoadError");
        return;
      }
      const detail = (await response.json()) as ChatSessionDetail;
      setActiveSession(detail);
    } catch {
      setActionErrorKey("assistant.messagesLoadError");
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  const loadMasterProfile = useCallback(async () => {
    setMasterProfileLoading(true);
    setMasterProfileErrorKey(null);
    try {
      const response = await fetch(
        "/api/backend/api/v1/coach/master-profile",
        { method: "GET", cache: "no-store" },
      );
      if (response.status === 404) {
        setMasterProfile(null);
        return;
      }
      if (!response.ok) {
        setMasterProfileErrorKey("assistant.masterProfileLoadError");
        return;
      }
      const raw: unknown = await response.json();
      setMasterProfile(normalizeMasterProfile(raw));
    } catch {
      setMasterProfileErrorKey("assistant.masterProfileLoadError");
    } finally {
      setMasterProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    setActiveSessionId(null);
    setActiveSession(null);
    setActionErrorKey(null);
    setLastLaunched(null);
    setPendingAttachments([]);
    setOptimisticUserMessage(null);
    void loadSessions(workspace);
  }, [workspace, loadSessions]);

  useEffect(() => {
    if (activeSessionId) {
      void loadSessionDetail(activeSessionId);
    } else {
      setActiveSession(null);
    }
  }, [activeSessionId, loadSessionDetail]);

  useEffect(() => {
    if (activeTab === "coach") {
      void loadMasterProfile();
    }
  }, [activeTab, loadMasterProfile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [activeSession?.messages.length, optimisticUserMessage?.id, sending]);

  const handleTabSwitch = (nextTab: AssistantTab) => {
    setActiveTab(nextTab);
    setMobileThreadsOpen(false);
    router.replace(`/chat?tab=${nextTab}`, { scroll: false });
  };

  const createSession = async (
    overrides?: Partial<{
      title: string;
      profile_source_text: string;
    }>,
  ): Promise<ChatSessionDetail | null> => {
    setCreatingThread(true);
    setActionErrorKey(null);
    try {
      const payload: Record<string, unknown> = {
        workspace,
        title:
          overrides?.title ||
          (workspace === "profile_coach"
            ? t("assistant.defaultCoachThreadTitle")
            : t("assistant.defaultRecruiterTitle")),
      };
      if (workspace === "profile_coach" && overrides?.profile_source_text) {
        payload.profile_source_text = overrides.profile_source_text;
      }

      const response = await fetch("/api/backend/api/v1/chat/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setActionErrorKey("assistant.threadsLoadError");
        return null;
      }
      const created = (await response.json()) as ChatSessionDetail;
      setSessions((prev) => [
        created,
        ...prev.filter((s) => s.id !== created.id),
      ]);
      setActiveSessionId(created.id);
      setActiveSession(created);
      setMobileThreadsOpen(false);
      if (workspace === "profile_coach") {
        setCoachSubTab("chat");
      }
      return created;
    } catch {
      setActionErrorKey("assistant.threadsLoadError");
      return null;
    } finally {
      setCreatingThread(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      const response = await fetch(
        `/api/backend/api/v1/chat/sessions/${sessionId}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        return;
      }
      setSessions((prev) => {
        const remaining = prev.filter((item) => item.id !== sessionId);
        if (activeSessionId === sessionId) {
          setActiveSessionId(remaining[0]?.id ?? null);
          if (remaining.length === 0) {
            setActiveSession(null);
          }
        }
        return remaining;
      });
    } catch {
      // Ignore delete error cleanly.
    }
  };

  const appendFilesAsAttachments = async (files: File[]) => {
    if (files.length === 0) return;
    setActionErrorKey(null);

    const remainingSlots = MAX_ATTACHMENTS - pendingAttachments.length;
    if (remainingSlots <= 0) {
      setActionErrorKey("assistant.attachmentLimitError");
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setActionErrorKey("assistant.attachmentLimitError");
    }

    const nextItems: PendingAttachment[] = [];

    for (const file of toProcess) {
      const lowerName = (file.name || "pasted-image.png").toLowerCase();
      const mimeType = file.type || "";
      const isImage = ALLOWED_IMAGE_MIMES.has(mimeType);
      const isDoc =
        !isImage && ALLOWED_DOC_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

      if (!isImage && !isDoc) {
        setActionErrorKey("assistant.attachmentUnsupported");
        continue;
      }
      if (isImage && file.size > MAX_IMAGE_BYTES) {
        setActionErrorKey("assistant.attachmentImageTooLarge");
        continue;
      }
      if (isDoc && file.size > MAX_DOC_BYTES) {
        setActionErrorKey("assistant.attachmentDocTooLarge");
        continue;
      }

      try {
        const dataUrl = await readFileAsDataUrl(file);
        const commaIndex = dataUrl.indexOf(",");
        const base64 = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
        const resolvedMime =
          mimeType ||
          (lowerName.endsWith(".pdf")
            ? "application/pdf"
            : lowerName.endsWith(".docx")
              ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              : lowerName.endsWith(".md")
                ? "text/markdown"
                : "text/plain");
        const resolvedName =
          file.name ||
          `screenshot-${Date.now()}.${mimeType.split("/")[1] || "png"}`;

        nextItems.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          filename: resolvedName,
          mime_type: resolvedMime,
          size_bytes: file.size,
          data_base64: base64,
          is_image: isImage,
          preview_url: isImage ? dataUrl : undefined,
        });
      } catch {
        setActionErrorKey("assistant.uploadError");
      }
    }

    if (nextItems.length > 0) {
      setPendingAttachments((prev) =>
        [...prev, ...nextItems].slice(0, MAX_ATTACHMENTS),
      );
    }
  };

  const handleComposerPaste = (
    event: React.ClipboardEvent<HTMLTextAreaElement>,
  ) => {
    const clipboard = event.clipboardData;
    if (!clipboard) return;

    const imageFiles: File[] = [];
    if (clipboard.items && clipboard.items.length > 0) {
      for (let idx = 0; idx < clipboard.items.length; idx += 1) {
        const item = clipboard.items[idx];
        if (item.kind === "file" && ALLOWED_IMAGE_MIMES.has(item.type)) {
          const blob = item.getAsFile();
          if (blob) {
            const ext = item.type.split("/")[1] || "png";
            const namedFile =
              blob.name && blob.name !== "image.png"
                ? blob
                : new File([blob], `screenshot-${Date.now()}.${ext}`, {
                    type: item.type,
                  });
            imageFiles.push(namedFile);
          }
        }
      }
    } else if (clipboard.files && clipboard.files.length > 0) {
      for (let idx = 0; idx < clipboard.files.length; idx += 1) {
        const file = clipboard.files[idx];
        if (ALLOWED_IMAGE_MIMES.has(file.type)) {
          imageFiles.push(file);
        }
      }
    }

    if (imageFiles.length > 0) {
      event.preventDefault();
      void appendFilesAsAttachments(imageFiles);
    }
  };

  const handleComposerFileInput = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const fileList = event.target.files;
    if (fileList && fileList.length > 0) {
      void appendFilesAsAttachments(Array.from(fileList));
    }
    if (composerFileInputRef.current) {
      composerFileInputRef.current.value = "";
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSendMessage = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const trimmed = promptText.trim();
    if ((!trimmed && pendingAttachments.length === 0) || sending) {
      return;
    }

    const previousPrompt = promptText;
    const previousAttachments = pendingAttachments;
    const contentToSend = trimmed || t("assistant.attachmentOnlyFallback");
    const optimisticMsg: ChatMessageItem = {
      id: `optimistic-${Date.now()}`,
      session_id: activeSessionId || "pending",
      role: "user",
      content: contentToSend,
      attachments_preview: previousAttachments.map((att) => ({
        filename: att.filename,
        mime_type: att.mime_type,
        kind: att.is_image ? "image" : "document",
        size_bytes: att.size_bytes,
      })),
      created_at: new Date().toISOString(),
    };

    // Optimistic UX: clear input and chips immediately, show user bubble + thinking placeholder
    setPromptText("");
    setPendingAttachments([]);
    setOptimisticUserMessage(optimisticMsg);
    setSending(true);
    setActionErrorKey(null);

    try {
      let sessionId = activeSessionId;
      if (!sessionId) {
        const created = await createSession();
        if (!created) {
          setOptimisticUserMessage(null);
          setPromptText(previousPrompt);
          setPendingAttachments(previousAttachments);
          notify({ variant: "error", titleKey: "assistant.sendError" });
          return;
        }
        sessionId = created.id;
      }

      const endpoint =
        activeTab === "coach"
          ? `/api/backend/api/v1/coach/sessions/${sessionId}/messages`
          : `/api/backend/api/v1/chat/sessions/${sessionId}/messages`;

      const attachmentsPayload =
        previousAttachments.length > 0
          ? previousAttachments.map((att) => ({
              filename: att.filename,
              mime_type: att.mime_type,
              data_base64: att.data_base64,
            }))
          : undefined;

      const body: Record<string, unknown> =
        activeTab === "coach"
          ? {
              content: contentToSend,
              target_language:
                targetLanguage === "es" ? "auto" : targetLanguage,
              ui_locale: locale,
            }
          : {
              content: contentToSend,
              mode: "auto",
              target_language: targetLanguage,
              ui_locale: locale,
            };

      if (attachmentsPayload) {
        body.attachments = attachmentsPayload;
      }

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        setOptimisticUserMessage(null);
        setPromptText(previousPrompt);
        setPendingAttachments(previousAttachments);
        notify({ variant: "error", titleKey: "assistant.sendError" });
        return;
      }
      const data = (await response.json()) as {
        user_message: ChatMessageItem;
        assistant_message: ChatMessageItem;
        detected_intent?: string | null;
        suggested_job_text?: string | null;
        suggested_job_title?: string | null;
        suggested_company?: string | null;
      };

      const mergedAssistant: ChatMessageItem = {
        ...data.assistant_message,
        detected_intent:
          data.assistant_message.detected_intent ??
          data.detected_intent ??
          null,
        suggested_job_text:
          data.assistant_message.suggested_job_text ??
          data.suggested_job_text ??
          null,
        suggested_job_title:
          data.assistant_message.suggested_job_title ??
          data.suggested_job_title ??
          null,
        suggested_company:
          data.assistant_message.suggested_company ??
          data.suggested_company ??
          null,
      };

      setOptimisticUserMessage(null);
      setActiveSession((prev) => {
        if (!prev || prev.id !== sessionId) {
          return prev;
        }
        const existingIds = new Set(prev.messages.map((item) => item.id));
        const nextMessages = [...prev.messages];
        if (!existingIds.has(data.user_message.id)) {
          nextMessages.push(data.user_message);
        }
        if (!existingIds.has(mergedAssistant.id)) {
          nextMessages.push(mergedAssistant);
        }
        return {
          ...prev,
          messages: nextMessages,
        };
      });
      void loadSessions(workspace);
    } catch {
      setOptimisticUserMessage(null);
      setPromptText(previousPrompt);
      setPendingAttachments(previousAttachments);
      notify({ variant: "error", titleKey: "assistant.sendError" });
    } finally {
      setSending(false);
    }
  };

  const handleLaunchTailorFromMessage = async (
    msg: ChatMessageItem,
    fallbackJobText?: string,
  ) => {
    const jobText = (msg.suggested_job_text || fallbackJobText || "").trim();
    if (jobText.length < 40) {
      setActionErrorKey("assistant.tailorMinChars");
      return;
    }
    const sessionId = activeSessionId;
    if (!sessionId) return;

    setLaunchingMessageId(msg.id);
    setActionErrorKey(null);
    setLastLaunched(null);
    try {
      const payload: Record<string, string> = {
        job_text: jobText,
      };
      if (msg.suggested_job_title?.trim()) {
        payload.job_title = msg.suggested_job_title.trim();
      }
      if (msg.suggested_company?.trim()) {
        payload.company = msg.suggested_company.trim();
      }
      if (targetLanguage !== "auto") {
        payload.target_language = targetLanguage;
      }

      const response = await fetch(
        `/api/backend/api/v1/chat/sessions/${sessionId}/launch-tailor`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) {
        setActionErrorKey("assistant.tailorLaunchError");
        return;
      }
      const result = (await response.json()) as LaunchTailorResponse;
      setLastLaunched(result);
      notify({ variant: "success", titleKey: "assistant.tailorLaunchedTitle" });
      void loadSessionDetail(sessionId);
    } catch {
      setActionErrorKey("assistant.tailorLaunchError");
    } finally {
      setLaunchingMessageId(null);
    }
  };

  const handleUploadProfileFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (file.size > MAX_DOC_BYTES) {
      setActionErrorKey("assistant.uploadError");
      return;
    }
    setUploadingProfile(true);
    setActionErrorKey(null);
    try {
      let sessionId = activeSessionId;
      if (!sessionId) {
        const created = await createSession();
        if (!created) {
          return;
        }
        sessionId = created.id;
      }

      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(
        `/api/backend/api/v1/coach/sessions/${sessionId}/upload-profile`,
        {
          method: "POST",
          body: formData,
        },
      );
      if (!response.ok) {
        setActionErrorKey("assistant.uploadError");
        return;
      }
      const updated = (await response.json()) as ChatSessionDetail;
      setActiveSession(updated);
      setSessions((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? {
                ...item,
                profile_source_filename: updated.profile_source_filename,
              }
            : item,
        ),
      );
    } catch {
      setActionErrorKey("assistant.uploadError");
    } finally {
      setUploadingProfile(false);
      if (profileFileInputRef.current) {
        profileFileInputRef.current.value = "";
      }
    }
  };

  const handleAttachPastedProfile = async () => {
    const trimmed = pasteText.trim();
    if (!trimmed) {
      return;
    }
    await createSession({
      profile_source_text: trimmed,
    });
    setPasteOpen(false);
    setPasteText("");
  };

  const handleSyncMasterProfile = async () => {
    setMasterProfileSyncing(true);
    setMasterProfileErrorKey(null);
    try {
      const response = await fetch(
        "/api/backend/api/v1/coach/master-profile/sync",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from_sources: true,
            target_language: targetLanguage === "es" ? "auto" : targetLanguage,
          }),
        },
      );
      if (!response.ok) {
        notify({
          variant: "error",
          titleKey: "assistant.masterProfileSyncError",
        });
        return;
      }
      const raw: unknown = await response.json();
      setMasterProfile(normalizeMasterProfile(raw));
      notify({
        variant: "success",
        titleKey: "assistant.masterProfileSyncedToast",
      });
    } catch {
      notify({
        variant: "error",
        titleKey: "assistant.masterProfileSyncError",
      });
    } finally {
      setMasterProfileSyncing(false);
    }
  };

  const handleCopyMessage = async (messageId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(messageId);
      setTimeout(() => {
        setCopiedMessageId((prev) => (prev === messageId ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  const handleCopyMasterSection = async (sectionId: string, text: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSectionId(sectionId);
      setTimeout(() => {
        setCopiedSectionId((prev) => (prev === sectionId ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  const renderSectionCopyButton = (sectionId: string, copyText: string) => (
    <button
      type="button"
      disabled={!copyText.trim()}
      onClick={() => void handleCopyMasterSection(sectionId, copyText)}
      className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)] disabled:opacity-40"
    >
      {copiedSectionId === sectionId ? (
        <>
          <Check
            className="h-3 w-3 text-[var(--status-success)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("common.copied")}</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
          <span>{t("common.copy")}</span>
        </>
      )}
    </button>
  );

  const renderConsolidatedProfileView = () => {
    const presentLabel = t("assistant.masterProfilePresent");
    const experiencesCopyText = masterProfile
      ? masterProfile.experiences
          .map((exp) => {
            const roleTitle = exp.role || exp.title || "";
            const header = [roleTitle, exp.company].filter(Boolean).join(" | ");
            const dates = [exp.start_date, exp.end_date || presentLabel]
              .filter(Boolean)
              .join(" - ");
            const bullets = (exp.highlights ?? exp.bullets ?? [])
              .map((b) => `- ${b}`)
              .join("\n");
            return [header, dates, exp.summary || "", bullets]
              .filter(Boolean)
              .join("\n");
          })
          .join("\n\n")
      : "";

    const educationCopyText = masterProfile
      ? masterProfile.education
          .map((edu) => {
            const title = [edu.degree, edu.field].filter(Boolean).join(", ");
            const school = edu.institution || edu.school || "";
            const dates =
              edu.dates ||
              [edu.start_date, edu.end_date].filter(Boolean).join(" - ");
            return [title, school, dates].filter(Boolean).join(" | ");
          })
          .join("\n")
      : "";

    const coursesCopyText = masterProfile
      ? masterProfile.courses_certifications
          .map((course) => {
            const title = course.name || course.title || "";
            const issuer = course.issuer || course.provider || "";
            const date = course.date || course.year || "";
            return [title, issuer, date].filter(Boolean).join(" | ");
          })
          .join("\n")
      : "";

    const skillsCopyText = masterProfile
      ? [
          masterProfile.skills.length > 0
            ? masterProfile.skills.join(", ")
            : "",
          masterProfile.languages.length > 0
            ? `${t("assistant.masterProfileLanguagesLabel")}: ${masterProfile.languages.join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : "";

    return (
      <section
        aria-label={t("assistant.masterProfileTitle")}
        className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-4 sm:p-5"
      >
        <div className="mx-auto max-w-[960px] space-y-4">
          {/* Header & Sync Action */}
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <UserCheck
                  className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  {t("assistant.masterProfileTitle")}
                </h3>
                {masterProfile?.updated_at && (
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                    {t("assistant.masterProfileLastSynced", {
                      ts: formatLocalTimestamp(masterProfile.updated_at) ?? "--",
                    })}
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                {t("assistant.masterProfileSubtitle")}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <select
                aria-label={t("assistant.langLabel")}
                value={targetLanguage === "es" ? "auto" : targetLanguage}
                onChange={(event) =>
                  setTargetLanguage(event.target.value as TargetLanguage)
                }
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="auto">{t("assistant.langAuto")}</option>
                <option value="en">{t("common.lang.en")}</option>
                <option value="pt-BR">{t("common.lang.pt")}</option>
              </select>

              <button
                type="button"
                disabled={masterProfileSyncing}
                onClick={() => void handleSyncMasterProfile()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${masterProfileSyncing ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {masterProfileSyncing
                    ? t("assistant.masterProfileSyncing")
                    : t("assistant.masterProfileSyncBtn")}
                </span>
              </button>
            </div>
          </div>

          {/* Content Body */}
          {masterProfileLoading || (!masterProfile && masterProfileSyncing) ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-20 animate-pulse rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)]" />
              <div className="h-28 animate-pulse rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)]" />
              <div className="h-40 animate-pulse rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)]" />
            </div>
          ) : masterProfileErrorKey ? (
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-soft)] p-4 text-xs text-[var(--status-danger)]">
              <span>{t(masterProfileErrorKey)}</span>
              <button
                type="button"
                onClick={() => void loadMasterProfile()}
                className="font-semibold underline"
              >
                {t("common.retry")}
              </button>
            </div>
          ) : !masterProfile ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
              <p className="mx-auto max-w-[560px] text-xs leading-relaxed text-[var(--text-muted)]">
                {t("assistant.masterProfileEmpty")}
              </p>
            </div>
          ) : (
            <div
              aria-busy={masterProfileSyncing}
              className={`grid grid-cols-1 gap-3 transition-opacity duration-150 md:grid-cols-2 ${
                masterProfileSyncing ? "opacity-75" : "opacity-100"
              }`}
            >
              {/* Headline */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 md:col-span-2">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t("assistant.masterProfileHeadline")}
                  </h4>
                  {renderSectionCopyButton("headline", masterProfile.headline)}
                </div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  {masterProfile.headline || t("assistant.masterProfileNoItems")}
                </p>
              </div>

              {/* Summary */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 md:col-span-2">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t("assistant.masterProfileSummary")}
                  </h4>
                  {renderSectionCopyButton("summary", masterProfile.summary)}
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-primary)]">
                  {masterProfile.summary || t("assistant.masterProfileNoItems")}
                </p>
              </div>

              {/* Experiences */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 md:col-span-2">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t("assistant.masterProfileExperiences")}
                  </h4>
                  {renderSectionCopyButton("experiences", experiencesCopyText)}
                </div>
                {masterProfile.experiences.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    {t("assistant.masterProfileNoItems")}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {masterProfile.experiences.map((exp, idx) => {
                      const roleTitle = exp.role || exp.title || "";
                      const bullets = exp.highlights ?? exp.bullets ?? [];
                      const dates = [
                        exp.start_date,
                        exp.end_date || presentLabel,
                      ]
                        .filter(Boolean)
                        .join(" - ");
                      return (
                        <div
                          key={`${exp.company || "exp"}-${idx}`}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[var(--text-primary)]">
                                {roleTitle || exp.company}
                              </p>
                              {roleTitle && exp.company && (
                                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                                  {exp.company}
                                </p>
                              )}
                            </div>
                            {dates && (
                              <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                                {dates}
                              </span>
                            )}
                          </div>
                          {exp.summary && (
                            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
                              {exp.summary}
                            </p>
                          )}
                          {bullets.length > 0 && (
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-primary)]">
                              {bullets.map((bullet, bIdx) => (
                                <li key={bIdx}>{bullet}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Education */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t("assistant.masterProfileEducation")}
                  </h4>
                  {renderSectionCopyButton("education", educationCopyText)}
                </div>
                {masterProfile.education.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    {t("assistant.masterProfileNoItems")}
                  </p>
                ) : (
                  <ul className="space-y-2.5 text-xs">
                    {masterProfile.education.map((edu, idx) => {
                      const dates =
                        edu.dates ||
                        [edu.start_date, edu.end_date]
                          .filter(Boolean)
                          .join(" - ");
                      return (
                        <li
                          key={idx}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                            <p className="font-semibold text-[var(--text-primary)]">
                              {[edu.degree, edu.field].filter(Boolean).join(", ")}
                            </p>
                            {dates && (
                              <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                                {dates}
                              </span>
                            )}
                          </div>
                          {(edu.institution || edu.school) && (
                            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                              {edu.institution || edu.school}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Courses & Certifications */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t("assistant.masterProfileCourses")}
                  </h4>
                  {renderSectionCopyButton("courses", coursesCopyText)}
                </div>
                {masterProfile.courses_certifications.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    {t("assistant.masterProfileNoItems")}
                  </p>
                ) : (
                  <ul className="space-y-2.5 text-xs">
                    {masterProfile.courses_certifications.map((course, idx) => {
                      const dateLabel = course.date || course.year;
                      const issuerLabel = course.issuer || course.provider;
                      return (
                        <li
                          key={idx}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                            <p className="font-semibold text-[var(--text-primary)]">
                              {course.name || course.title}
                            </p>
                            {dateLabel && (
                              <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                                {dateLabel}
                              </span>
                            )}
                          </div>
                          {issuerLabel && (
                            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                              {issuerLabel}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Skills & Languages */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 md:col-span-2">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t("assistant.masterProfileSkills")}
                  </h4>
                  {renderSectionCopyButton("skills", skillsCopyText)}
                </div>
                {masterProfile.skills.length === 0 &&
                masterProfile.languages.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    {t("assistant.masterProfileNoItems")}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {masterProfile.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {masterProfile.skills.map((skill, idx) => (
                          <span
                            key={`${skill}-${idx}`}
                            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}
                    {masterProfile.languages.length > 0 && (
                      <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          {t("assistant.masterProfileLanguagesLabel")}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {masterProfile.languages.map((lang, idx) => (
                            <span
                              key={`${lang}-${idx}`}
                              className="rounded-full border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                            >
                              {lang}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    );
  };

  const renderThreadList = () => (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {t("assistant.threadsTitle")}
        </h2>
        <button
          type="button"
          disabled={creatingThread}
          onClick={() => void createSession()}
          className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-55"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>
            {creatingThread
              ? t("assistant.creatingThread")
              : t("assistant.newThreadBtn")}
          </span>
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {sessionsLoading ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-14 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]"
              />
            ))}
          </div>
        ) : sessionsErrorKey ? (
          <div className="rounded-[var(--radius-sm)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-soft)] p-3 text-xs text-[var(--status-danger)]">
            <p>{t(sessionsErrorKey)}</p>
            <button
              type="button"
              onClick={() => void loadSessions(workspace)}
              className="mt-2 font-semibold underline"
            >
              {t("common.retry")}
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">
            {t("assistant.threadsEmpty")}
          </p>
        ) : (
          sessions.map((session) => {
            const isSelected = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                className={`group flex items-center justify-between gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-2 transition-colors duration-150 ${
                  isSelected
                    ? "border-[var(--accent-primary)]/45 bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                    : "border-transparent bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveSessionId(session.id);
                    setMobileThreadsOpen(false);
                    if (workspace === "profile_coach") {
                      setCoachSubTab("chat");
                    }
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-xs font-semibold">
                    {session.title}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--text-muted)]">
                    {formatLocalTimestamp(session.updated_at) ?? "--"}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSession(session.id)}
                  aria-label={t("assistant.deleteThreadAria", {
                    title: session.title,
                  })}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] opacity-70 transition-colors duration-150 hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)] hover:opacity-100"
                >
                  <Trash2
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const messages = activeSession?.messages ?? [];
  const visibleMessages = optimisticUserMessage
    ? [...messages, optimisticUserMessage]
    : messages;
  const showConsolidatedProfileTab =
    activeTab === "coach" && coachSubTab === "profile";

  return (
    <main className="mx-auto flex h-[calc(100vh-58px-2rem)] min-h-[540px] max-w-[1440px] flex-col overflow-hidden px-4 py-3 sm:px-6">
      {/* Top Header + 2-Tab Switcher */}
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-semibold tracking-tight text-[var(--text-primary)] sm:text-xl">
            {t("assistant.title")}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            {t("assistant.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileThreadsOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] lg:hidden"
          >
            <MessageSquare
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {t("assistant.mobileThreadsBtn")}
          </button>

          <div
            role="tablist"
            aria-label={t("assistant.tabListAria")}
            className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "recruiter"}
              onClick={() => handleTabSwitch("recruiter")}
              className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                activeTab === "recruiter"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Briefcase
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t("assistant.tabRecruiter")}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "coach"}
              onClick={() => handleTabSwitch("coach")}
              className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                activeTab === "coach"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Sparkles
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t("assistant.tabCoach")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Contextual Explanation Card (Distinct per Tab, Explicitly Grounded in Base CV + RAG) */}
      <section
        aria-label={
          activeTab === "recruiter"
            ? t("assistant.recruiterExplainTitle")
            : t("assistant.coachExplainTitle")
        }
        className="mb-3 shrink-0 rounded-[var(--radius-md)] border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)] px-4 py-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database
              className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">
              {activeTab === "recruiter"
                ? t("assistant.recruiterExplainTitle")
                : t("assistant.coachExplainTitle")}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
              <BookOpen
                className="h-3 w-3"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {t("assistant.ragBadge")}
            </span>
            {activeTab === "coach" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-success)]">
                <ShieldCheck
                  className="h-3 w-3"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {t("assistant.zeroScrapingBadge")}
              </span>
            )}
          </div>
        </div>
        <p className="mt-1.5 hidden text-xs leading-relaxed text-[var(--text-muted)] sm:block">
          {activeTab === "recruiter"
            ? t("assistant.recruiterExplainBody")
            : t("assistant.coachExplainBody")}
        </p>
      </section>

      {/* Split Workbench Body: Left Threads Rail + Main Conversation Pane */}
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {/* Desktop Thread Sidebar */}
        <aside className="hidden min-h-0 w-[264px] shrink-0 flex-col overflow-hidden border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)] lg:flex">
          {renderThreadList()}
        </aside>

        {/* Mobile Thread Drawer */}
        {mobileThreadsOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label={t("common.close")}
              onClick={() => setMobileThreadsOpen(false)}
              className="fixed inset-0 bg-black/45"
            />
            <aside className="relative z-10 flex h-full min-h-0 w-[280px] max-w-[85vw] flex-col overflow-hidden border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              {renderThreadList()}
            </aside>
          </div>
        )}

        {/* Right Main Pane */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* Profile Coach Sub-Tab Bar (Coach Chat vs My Consolidated Profile) */}
          {activeTab === "coach" && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2">
              <div
                role="tablist"
                aria-label={t("assistant.coachSubTabListAria")}
                className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={coachSubTab === "chat"}
                  onClick={() => setCoachSubTab("chat")}
                  className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    coachSubTab === "chat"
                      ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-sm"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <MessageSquare
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("assistant.coachSubTabChat")}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={coachSubTab === "profile"}
                  onClick={() => setCoachSubTab("profile")}
                  className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    coachSubTab === "profile"
                      ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-sm"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <UserCheck
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("assistant.coachSubTabProfile")}</span>
                </button>
              </div>
            </div>
          )}

          {showConsolidatedProfileTab ? (
            renderConsolidatedProfileView()
          ) : (
            <>
              {/* Workspace Controls Toolbar */}
              <div className="shrink-0 space-y-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
                {activeTab === "recruiter" ? (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <label
                      htmlFor="assistant-lang-select"
                      className="text-xs font-medium text-[var(--text-muted)]"
                    >
                      {t("assistant.langLabel")}
                    </label>
                    <select
                      id="assistant-lang-select"
                      value={targetLanguage}
                      onChange={(event) =>
                        setTargetLanguage(event.target.value as TargetLanguage)
                      }
                      className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                    >
                      <option value="auto">{t("assistant.langAuto")}</option>
                      <option value="en">{t("common.lang.en")}</option>
                      <option value="pt-BR">{t("common.lang.pt")}</option>
                      <option value="es">{t("common.lang.es")}</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {/* Profile Source Helper Bar + Language Selector (Zero Fixed Platform List) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--text-muted)]">
                        <FileText
                          className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {activeSession?.profile_source_filename
                            ? t("assistant.coachSourceAttachedFile", {
                                filename: activeSession.profile_source_filename,
                              })
                            : activeSession?.profile_source_text
                              ? t("assistant.coachSourceAttachedText", {
                                  chars: activeSession.profile_source_text.length,
                                })
                              : t("assistant.coachSourceNone")}
                        </span>
                      </div>

                      <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                        <input
                          ref={profileFileInputRef}
                          type="file"
                          accept=".pdf,.docx,.md,.txt"
                          onChange={(event) =>
                            void handleUploadProfileFile(event)
                          }
                          className="sr-only"
                        />
                        <button
                          type="button"
                          disabled={uploadingProfile}
                          onClick={() => profileFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
                        >
                          <Upload
                            className="h-3.5 w-3.5"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>
                            {uploadingProfile
                              ? t("assistant.coachUploading")
                              : t("assistant.coachUploadBtn")}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPasteOpen((prev) => !prev)}
                          className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                        >
                          {t("assistant.coachPasteToggle")}
                        </button>
                        <select
                          aria-label={t("assistant.langLabel")}
                          value={
                            targetLanguage === "es" ? "auto" : targetLanguage
                          }
                          onChange={(event) =>
                            setTargetLanguage(
                              event.target.value as TargetLanguage,
                            )
                          }
                          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs font-medium text-[var(--text-primary)]"
                        >
                          <option value="auto">{t("assistant.langAuto")}</option>
                          <option value="en">{t("common.lang.en")}</option>
                          <option value="pt-BR">{t("common.lang.pt")}</option>
                        </select>
                      </div>
                    </div>

                    {pasteOpen && (
                      <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                        <textarea
                          rows={3}
                          value={pasteText}
                          onChange={(event) => setPasteText(event.target.value)}
                          placeholder={t("assistant.coachPastePlaceholder")}
                          className="w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setPasteOpen(false)}
                            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)]"
                          >
                            {t("common.cancel")}
                          </button>
                          <button
                            type="button"
                            disabled={!pasteText.trim() || creatingThread}
                            onClick={() => void handleAttachPastedProfile()}
                            className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1 text-xs font-semibold text-[var(--text-on-accent)] disabled:opacity-45"
                          >
                            {t("assistant.coachSavePasteBtn")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Messages Viewport */}
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
                {messagesLoading && visibleMessages.length === 0 ? (
                  <div className="space-y-3" aria-busy="true">
                    <div className="h-16 w-2/3 animate-pulse rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)]" />
                    <div className="ml-auto h-24 w-3/4 animate-pulse rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)]" />
                  </div>
                ) : visibleMessages.length === 0 && !sending ? (
                  <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                      {activeTab === "coach" ? (
                        <Sparkles
                          className="h-5 w-5"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <MessageSquare
                          className="h-5 w-5"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <h3 className="mt-3 font-display text-sm font-semibold text-[var(--text-primary)]">
                      {activeTab === "coach"
                        ? t("assistant.coachEmptyTitle")
                        : t("assistant.recruiterEmptyTitle")}
                    </h3>
                    <p className="mt-1 max-w-[460px] text-xs leading-relaxed text-[var(--text-muted)]">
                      {activeTab === "coach"
                        ? t("assistant.coachEmptyBody")
                        : t("assistant.recruiterEmptyBody")}
                    </p>
                  </div>
                ) : (
                  <>
                    {visibleMessages.map((msg, msgIndex) => {
                      const isUser = msg.role === "user";
                      const citedFacts = msg.cited_facts_preview ?? [];
                      const attachments = msg.attachments_preview ?? [];
                      const showLaunchTailorCta =
                        !isUser &&
                        activeTab === "recruiter" &&
                        !msg.linked_job_id &&
                        (msg.detected_intent === "job_description" ||
                          Boolean(msg.suggested_job_text));
                      const prevUserMsg =
                        msgIndex > 0 &&
                        visibleMessages[msgIndex - 1]?.role === "user"
                          ? visibleMessages[msgIndex - 1].content
                          : undefined;

                      return (
                        <article
                          key={msg.id}
                          className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                        >
                          <div
                            className={`max-w-[88%] rounded-[var(--radius-md)] border px-3.5 py-3 text-xs leading-relaxed sm:max-w-[78%] ${
                              isUser
                                ? "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--text-primary)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                            }`}
                          >
                            <div className="mb-1.5 flex items-center justify-between gap-3">
                              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                                {isUser
                                  ? t("assistant.roleUser")
                                  : t("assistant.roleAssistant")}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                                  {formatLocalTimestamp(msg.created_at) ?? "--"}
                                </span>
                                {!isUser && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyMessage(
                                        msg.id,
                                        msg.content,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                  >
                                    {copiedMessageId === msg.id ? (
                                      <>
                                        <Check
                                          className="h-3 w-3 text-[var(--status-success)]"
                                          strokeWidth={1.75}
                                          aria-hidden="true"
                                        />
                                        <span>{t("common.copied")}</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy
                                          className="h-3 w-3"
                                          strokeWidth={1.75}
                                          aria-hidden="true"
                                        />
                                        <span>{t("common.copy")}</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Saved Attachment Badges */}
                            {attachments.length > 0 && (
                              <div className="mb-2 flex flex-wrap gap-1.5">
                                {attachments.map((att, idx) => {
                                  const isImg =
                                    att.kind === "image" ||
                                    (att.mime_type || "").startsWith("image/");
                                  return (
                                    <span
                                      key={`${att.filename}-${idx}`}
                                      className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                                    >
                                      {isImg ? (
                                        <ImageIcon
                                          className="h-3 w-3 shrink-0 text-[var(--accent-primary)]"
                                          strokeWidth={1.75}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <FileText
                                          className="h-3 w-3 shrink-0 text-[var(--accent-primary)]"
                                          strokeWidth={1.75}
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span className="max-w-[180px] truncate">
                                        {att.filename}
                                      </span>
                                    </span>
                                  );
                                })}
                              </div>
                            )}

                            <div className="whitespace-pre-wrap break-words">
                              {msg.content}
                            </div>

                            {/* Inline 1-click Launch CV Tailoring CTA when JD detected */}
                            {showLaunchTailorCta && (
                              <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5">
                                <button
                                  type="button"
                                  disabled={launchingMessageId === msg.id}
                                  onClick={() =>
                                    void handleLaunchTailorFromMessage(
                                      msg,
                                      prevUserMsg,
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-55"
                                >
                                  <Briefcase
                                    className="h-3.5 w-3.5 shrink-0"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {launchingMessageId === msg.id
                                      ? t("assistant.launchingTailorForJobBtn")
                                      : t("assistant.launchTailorForJobBtn")}
                                  </span>
                                </button>
                              </div>
                            )}

                            {/* Linked Job / Batch Tailoring Redirect */}
                            {msg.linked_job_id && (
                              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--status-success)]/35 bg-[var(--status-success-soft)] px-3 py-2">
                                <span className="text-xs font-semibold text-[var(--status-success)]">
                                  {t("assistant.tailorLaunchedTitle")}
                                </span>
                                <Link
                                  href={`/jobs?jobId=${msg.linked_job_id}${msg.linked_batch_id ? `&batchId=${msg.linked_batch_id}` : ""}`}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                                >
                                  <span>
                                    {t("assistant.tailorLaunchedLink")}
                                  </span>
                                  <ExternalLink
                                    className="h-3 w-3"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </Link>
                              </div>
                            )}

                            {/* Verifiable Cited RAG Facts Chips */}
                            {!isUser && citedFacts.length > 0 && (
                              <div className="mt-3 border-t border-[var(--border-subtle)] pt-2">
                                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                  {t("assistant.citedMemoryLabel", {
                                    count: citedFacts.length,
                                  })}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {citedFacts.map((fact) => (
                                    <span
                                      key={fact.id}
                                      title={fact.content}
                                      className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)]"
                                    >
                                      <Database
                                        className="h-2.5 w-2.5 shrink-0 text-[var(--accent-primary)]"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                      <span className="max-w-[260px] truncate">
                                        {fact.content}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}

                    {/* Animated Thinking Placeholder Bubble */}
                    {sending && (
                      <article
                        className="flex flex-col items-start"
                        aria-live="polite"
                        aria-busy="true"
                      >
                        <div className="max-w-[88%] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs leading-relaxed text-[var(--text-primary)] sm:max-w-[78%]">
                          <div className="mb-1.5 flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                              {t("assistant.roleAssistant")}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[var(--text-muted)]">
                            <Sparkles
                              className="h-3.5 w-3.5 shrink-0 animate-pulse text-[var(--accent-primary)]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span className="font-medium">
                              {t("assistant.thinkingBubble")}
                            </span>
                            <span
                              className="inline-flex items-center gap-1"
                              aria-hidden="true"
                            >
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-primary)]/75" />
                              <span
                                className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-primary)]/75"
                                style={{ animationDelay: "150ms" }}
                              />
                              <span
                                className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-primary)]/75"
                                style={{ animationDelay: "300ms" }}
                              />
                            </span>
                          </div>
                        </div>
                      </article>
                    )}
                  </>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Error Banner */}
              {actionErrorKey && (
                <div
                  role="alert"
                  className="mx-4 mb-2 flex shrink-0 items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--status-danger)]/40 bg-[var(--status-danger-soft)] px-3 py-2 text-xs text-[var(--status-danger)]"
                >
                  <span className="flex items-center gap-1.5">
                    <AlertCircle
                      className="h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {t(actionErrorKey)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActionErrorKey(null)}
                    aria-label={t("common.close")}
                  >
                    <X
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              )}

              {/* Direct Launch CV Tailoring Confirmation */}
              {lastLaunched && (
                <div className="mx-4 mb-2 flex shrink-0 items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--status-success)]/40 bg-[var(--status-success-soft)] px-3 py-2 text-xs text-[var(--status-success)]">
                  <span className="font-semibold">
                    {t("assistant.tailorLaunchedTitle")}
                  </span>
                  <Link
                    href={
                      lastLaunched.redirect_url ||
                      `/jobs?jobId=${lastLaunched.job_id}`
                    }
                    className="inline-flex items-center gap-1 font-semibold underline"
                  >
                    <span>{t("assistant.tailorLaunchedLink")}</span>
                    <ExternalLink
                      className="h-3 w-3"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              )}

              {/* Unified Grounded Chat Composer with Paste Screenshots & File Attachments */}
              <form
                onSubmit={(event) => void handleSendMessage(event)}
                className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
              >
                {/* Pending Attachment Thumbnail Chips */}
                {pendingAttachments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pl-1.5 pr-2 text-xs"
                      >
                        {att.is_image && att.preview_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={att.preview_url}
                            alt={att.filename}
                            className="h-8 w-8 rounded-[4px] object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--bg-surface-subtle)] text-[var(--accent-primary)]">
                            <FileText
                              className="h-4 w-4"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="max-w-[160px] truncate text-[11px] font-medium text-[var(--text-primary)]">
                            {att.filename}
                          </p>
                          <p className="font-mono text-[10px] text-[var(--text-muted)]">
                            {formatBytesCompact(att.size_bytes)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => handleRemoveAttachment(att.id)}
                          aria-label={t("assistant.removeAttachmentAria", {
                            filename: att.filename,
                          })}
                          className="rounded-[4px] p-0.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <X
                            className="h-3.5 w-3.5"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
                  <input
                    ref={composerFileInputRef}
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp,.pdf,.docx,.md,.txt"
                    onChange={handleComposerFileInput}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    disabled={
                      sending || pendingAttachments.length >= MAX_ATTACHMENTS
                    }
                    onClick={() => composerFileInputRef.current?.click()}
                    aria-label={t("assistant.attachFileAria")}
                    title={t("assistant.attachFileAria")}
                    className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors duration-150 hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Paperclip
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>

                  <textarea
                    rows={2}
                    disabled={sending}
                    value={promptText}
                    onChange={(event) => setPromptText(event.target.value)}
                    onPaste={handleComposerPaste}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder={
                      activeTab === "coach"
                        ? t("assistant.coachPromptPlaceholder")
                        : t("assistant.recruiterPromptPlaceholder")
                    }
                    className="order-first min-h-[44px] w-full resize-none rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 sm:order-none sm:w-auto sm:flex-1"
                  />

                  <button
                    type="submit"
                    disabled={
                      sending ||
                      (!promptText.trim() && pendingAttachments.length === 0)
                    }
                    className="ml-auto inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45 sm:ml-0"
                  >
                    <Send
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>
                      {sending
                        ? t("assistant.sendingBtn")
                        : t("assistant.sendBtn")}
                    </span>
                  </button>
                </div>

                <p className="text-[11px] text-[var(--text-muted)]">
                  {t("assistant.composerPasteHint")}
                </p>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
