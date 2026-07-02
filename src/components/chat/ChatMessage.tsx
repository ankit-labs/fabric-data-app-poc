import { Bot, User } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant";
  text: string;
  content?: ReactNode;
  isSuggested?: boolean;
  isLoading?: boolean;
}

interface ChatMessageProps {
  message: ChatMessageData;
  onSuggestedClick?: (text: string) => void;
}

export function ChatMessage({ message, onSuggestedClick }: ChatMessageProps) {
  const isUser = message.role === "user";

  return (
    <div className={cn("flex gap-m", isUser ? "flex-row-reverse" : "flex-row")}>
      <div
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          isUser ? "bg-primary" : "bg-accent",
        )}
      >
        {isUser ? (
          <User className="icon-size-200 text-primary-foreground" />
        ) : (
          <Bot className="icon-size-200 text-accent-foreground" />
        )}
      </div>

      <div className={cn("flex max-w-[85%] flex-col gap-xs", isUser ? "items-end" : "items-start")}>
        <div
          className={cn(
            "rounded-2xl px-m py-s text-300 leading-relaxed",
            isUser
              ? "bg-primary text-primary-foreground"
              : "bg-card text-card-foreground",
          )}
        >
          {message.isLoading ? (
            <span className="flex items-center gap-xs">
              <span className="inline-block size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:0ms]" />
              <span className="inline-block size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:150ms]" />
              <span className="inline-block size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:300ms]" />
            </span>
          ) : message.isSuggested && onSuggestedClick ? (
            <button
              type="button"
              onClick={() => onSuggestedClick(message.text)}
              className="text-left text-accent-foreground underline decoration-accent-foreground/30 underline-offset-2 transition-colors hover:decoration-accent-foreground"
            >
              {message.text}
            </button>
          ) : (
            <p className="m-0">{message.text}</p>
          )}
        </div>

        {message.content ? (
          <div className="mt-xs w-full rounded-2xl border border-card-stroke bg-card p-m">
            {message.content}
          </div>
        ) : null}
      </div>
    </div>
  );
}
