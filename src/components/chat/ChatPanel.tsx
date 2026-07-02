import { useState, useRef, useEffect, useCallback } from "react";
import { MessageCircle, X, Send, Sparkles, ChevronLeft, BarChart3, LineChart, PieChart, Table2, List, RotateCcw, Settings, Cpu } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatMessage, type ChatMessageData } from "./ChatMessage";
import { ChatVisualResult } from "./ChatVisualResult";
import { parseIntent, generateSuggestedQuestions, type ParsedIntent, type QueryType } from "@/lib/chat-intent";
import { parseWithLLM, configureLLM, getLLMConfig } from "@/lib/llm-service";
import type { ModelColumn, ModelMeasure } from "@/lib/schema-utils";

interface ChatPanelProps {
  connection: string;
  measures: ModelMeasure[];
  columns: ModelColumn[];
}

interface ConversationContext {
  lastIntent: ParsedIntent | null;
  lastQuery: string;
}

const CHART_OPTIONS: { type: QueryType; icon: typeof BarChart3; label: string }[] = [
  { type: "kpi", icon: List, label: "KPI" },
  { type: "trend", icon: LineChart, label: "Trend" },
  { type: "breakdown", icon: BarChart3, label: "Breakdown" },
  { type: "detail", icon: Table2, label: "Detail" },
];

export function ChatPanel({ connection, measures, columns }: ChatPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [input, setInput] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [context, setContext] = useState<ConversationContext>({ lastIntent: null, lastQuery: "" });
  const [showSettings, setShowSettings] = useState(false);
  const [llmConfig, setLlmConfig] = useState(() => getLLMConfig());
  const [endpointInput, setEndpointInput] = useState(llmConfig?.endpoint ?? "");
  const [apiKeyInput, setApiKeyInput] = useState(llmConfig?.apiKey ?? "");
  const [modelInput, setModelInput] = useState(llmConfig?.model ?? "");

  const listRef = useRef<HTMLDivElement>(null);

  const llmAvailable = getLLMConfig() !== null;
  const aiLabel = llmAvailable ? `AI (${getLLMConfig()!.model.split("/").pop()})` : null;

  const suggestedQuestions = generateSuggestedQuestions(measures, columns);

  useEffect(() => {
    if (messages.length === 0 && suggestedQuestions.length > 0) {
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          text: llmAvailable
            ? "I'm connected to your data. Ask me anything about patients, conditions, procedures, or trends."
            : "Ask me anything about your data — I can show KPIs, trends, breakdowns, and more.",
          content: (
            <div className="flex flex-col gap-xs">
              {suggestedQuestions.map((q, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSuggestedClick(q)}
                  className="w-full rounded-lg border border-card-stroke bg-background px-m py-s text-left text-200 text-card-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {q}
                </button>
              ))}
            </div>
          ),
        },
      ]);
    }
  }, [suggestedQuestions, llmAvailable]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const addMessage = useCallback((msg: ChatMessageData) => {
    setMessages((prev) => [...prev, msg]);
  }, []);

  const reExecuteIntent = useCallback(
    (intent: ParsedIntent) => {
      const messageId = `result-${Date.now()}`;
      addMessage({
        id: messageId,
        role: "assistant",
        text: intent.label,
        content: (
          <div className="flex flex-col gap-s">
            <ChatVisualResult intent={intent} connection={connection} />
            <div className="flex flex-wrap gap-xs pt-xs">
              {CHART_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => {
                      const newIntent = { ...intent, type: opt.type, label: `${opt.label} of ${intent.measures.map((m) => m.name).join(", ")}` };
                      reExecuteIntent(newIntent);
                    }}
                    className={cn(
                      "flex items-center gap-xs rounded-lg border px-s py-xxs text-100 transition-colors",
                      intent.type === opt.type
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-card-stroke text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                    )}
                  >
                    <Icon className="icon-size-100" />
                    {opt.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setContext({ lastIntent: null, lastQuery: "" });
                  addMessage({ id: `reset-${Date.now()}`, role: "assistant", text: "Conversation reset. Ask me something new!" });
                }}
                className="flex items-center gap-xs rounded-lg border border-card-stroke px-s py-xxs text-100 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                <RotateCcw className="icon-size-100" />
                Reset
              </button>
            </div>
          </div>
        ),
      });
      setContext((prev) => ({ ...prev, lastIntent: intent }));
    },
    [connection, addMessage],
  );

  const renderChartTypeBar = useCallback(
    (intent: ParsedIntent) => (
      <div className="flex flex-wrap gap-xs pt-xs">
        {CHART_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          return (
            <button
              key={opt.type}
              type="button"
              onClick={() => {
                const newIntent = { ...intent, type: opt.type, label: `${opt.label} of ${intent.measures.map((m) => m.name).join(", ")}` };
                reExecuteIntent(newIntent);
              }}
              className={cn(
                "flex items-center gap-xs rounded-lg border px-s py-xxs text-100 transition-colors",
                intent.type === opt.type
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-card-stroke text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              <Icon className="icon-size-100" />
              {opt.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setContext({ lastIntent: null, lastQuery: "" });
            addMessage({ id: `reset-${Date.now()}`, role: "assistant", text: "Conversation reset. Ask me something new!" });
          }}
          className="flex items-center gap-xs rounded-lg border border-card-stroke px-s py-xxs text-100 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <RotateCcw className="icon-size-100" />
          Reset
        </button>
      </div>
    ),
    [reExecuteIntent, addMessage],
  );

  const handleSuggestedClick = useCallback(
    (text: string) => {
      addMessage({ id: `user-${Date.now()}`, role: "user", text });
      handleQuery(text);
    },
    [measures, columns, connection],
  );

  const handleQuery = useCallback(
    async (queryText: string) => {
      setIsProcessing(true);

      const llmResult = await parseWithLLM(queryText, measures, columns);

      if (llmResult?.intent) {
        await new Promise((r) => setTimeout(r, 300));

        const intent = llmResult.intent;
        const responseText = llmResult.response;

        const messageId = `result-${Date.now()}`;
        addMessage({
          id: messageId,
          role: "assistant",
          text: responseText || intent.label,
          content: (
            <div className="flex flex-col gap-s">
              <ChatVisualResult intent={intent} connection={connection} />
              {renderChartTypeBar(intent)}
            </div>
          ),
        });
        setContext({ lastIntent: intent, lastQuery: queryText });
        setIsProcessing(false);
        return;
      }

      const intent = parseIntent(queryText, measures, columns, context);

      await new Promise((r) => setTimeout(r, 400));

      if (!intent) {
        addMessage({
          id: `err-${Date.now()}`,
          role: "assistant",
          text: llmResult?.response
            ? llmResult.response
            : "I couldn't understand that. Try rephrasing — for example: \"Show me Total Conditions\", \"Trend by month\", or \"Top 10 conditions\".",
        });
        setIsProcessing(false);
        return;
      }

      const messageId = `result-${Date.now()}`;
      addMessage({
        id: messageId,
        role: "assistant",
        text: intent.label,
        content: (
          <div className="flex flex-col gap-s">
            <ChatVisualResult intent={intent} connection={connection} />
            {renderChartTypeBar(intent)}
          </div>
        ),
      });
      setContext({ lastIntent: intent, lastQuery: queryText });
      setIsProcessing(false);
    },
    [measures, columns, connection, addMessage, context, renderChartTypeBar],
  );

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text || isProcessing) return;

    setInput("");
    addMessage({ id: `user-${Date.now()}`, role: "user", text });
    handleQuery(text);
  }, [input, isProcessing, addMessage, handleQuery]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSaveSettings = useCallback(() => {
    if (!endpointInput || !apiKeyInput || !modelInput) return;
    const cfg = { endpoint: endpointInput, apiKey: apiKeyInput, model: modelInput };
    configureLLM(cfg);
    setLlmConfig(cfg);
    setShowSettings(false);
    addMessage({
      id: `settings-${Date.now()}`,
      role: "assistant",
      text: `AI configured with model "${modelInput}". Ask me anything about your data!`,
    });
  }, [endpointInput, apiKeyInput, modelInput, addMessage]);

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
        />
      )}

      {showSettings && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-card-stroke bg-card p-xl shadow-[var(--elevation-chat)]">
            <div className="mb-m flex items-center justify-between">
              <h3 className="m-0 font-heading text-400 font-semibold text-card-foreground">AI Settings</h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="icon-size-200" />
              </button>
            </div>

            <div className="flex flex-col gap-m">
              <label className="flex flex-col gap-xs">
                <span className="text-200 font-medium text-card-foreground">API Endpoint</span>
                <input
                  type="text"
                  value={endpointInput}
                  onChange={(e) => setEndpointInput(e.target.value)}
                  placeholder="https://integrate.api.nvidia.com/v1"
                  className="rounded-xl border border-input bg-background px-m py-s text-300 text-foreground outline-none transition-colors focus:border-ring"
                />
              </label>

              <label className="flex flex-col gap-xs">
                <span className="text-200 font-medium text-card-foreground">API Key</span>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="nvapi-..."
                  className="rounded-xl border border-input bg-background px-m py-s text-300 text-foreground outline-none transition-colors focus:border-ring"
                />
              </label>

              <label className="flex flex-col gap-xs">
                <span className="text-200 font-medium text-card-foreground">Model</span>
                <input
                  type="text"
                  value={modelInput}
                  onChange={(e) => setModelInput(e.target.value)}
                  placeholder="nvidia/nemotron-3-super-120b-a12b"
                  className="rounded-xl border border-input bg-background px-m py-s text-300 text-foreground outline-none transition-colors focus:border-ring"
                />
              </label>

              <button
                type="button"
                onClick={handleSaveSettings}
                disabled={!endpointInput || !apiKeyInput || !modelInput}
                className="mt-s rounded-xl bg-primary px-l py-s text-300 font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                Save & Connect
              </button>
            </div>
          </div>
        </div>
      )}

      <aside
        className={cn(
          "fixed right-0 top-0 z-50 flex h-full w-full flex-col bg-card shadow-[var(--elevation-chat)]",
          "sm:w-[480px]",
          isOpen ? "animate-slide-in-right" : "translate-x-full",
        )}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-card-stroke px-l py-m">
          <div className="flex items-center gap-m">
            <div className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-mc-purple to-mc-peach">
              {llmAvailable ? (
                <Cpu className="icon-size-200 text-white" />
              ) : (
                <Sparkles className="icon-size-200 text-white" />
              )}
            </div>
            <div>
              <h2 className="text-300 font-semibold text-card-foreground">Ask about your data</h2>
              <p className="flex items-center gap-xs text-100 text-muted-foreground">
                {measures.length} measures &middot; {columns.length} columns
                {llmAvailable && aiLabel && (
                  <span className="flex items-center gap-xxs text-mc-mint">
                    &middot; <Cpu className="icon-size-100" /> {aiLabel}
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-xs">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              aria-label="AI settings"
            >
              <Settings className="icon-size-200" />
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              aria-label="Close chat panel"
            >
              <ChevronLeft className="icon-size-200" />
            </button>
          </div>
        </header>

        <div
          ref={listRef}
          className="flex-1 overflow-y-auto px-l py-m"
        >
          <div className="flex flex-col gap-m">
            {messages.map((msg) => (
              <ChatMessage
                key={msg.id}
                message={msg}
                onSuggestedClick={handleSuggestedClick}
              />
            ))}
          </div>
        </div>

        <div className="shrink-0 border-t border-card-stroke px-l py-m">
          <div className="flex items-center gap-s rounded-xl border border-input bg-background px-m py-xs transition-colors focus-within:border-ring">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={llmAvailable ? "Ask AI about your data..." : "Ask a question..."}
              disabled={isProcessing}
              className="min-w-0 flex-1 bg-transparent text-300 text-foreground outline-none placeholder:text-muted-foreground"
            />
            <button
              type="button"
              onClick={handleSend}
              disabled={!input.trim() || isProcessing}
              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            >
              <Send className="icon-size-200" />
            </button>
          </div>
        </div>
      </aside>

      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={cn(
          "fixed bottom-xxl right-xxl z-30 flex size-14 items-center justify-center",
          "rounded-full bg-primary text-primary-foreground shadow-lg",
          "transition-all hover:scale-105 hover:shadow-xl",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
        aria-label="Open AI chat"
      >
        <MessageCircle className="icon-size-600" />
      </button>
    </>
  );
}
