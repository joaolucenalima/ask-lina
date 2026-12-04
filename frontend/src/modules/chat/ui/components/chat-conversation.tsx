import { AnimatePresence, motion, useAnimationControls } from "motion/react";
import * as React from "react";
import {
  ENTRANCE_STEP,
  popOrigin,
  popTransition,
  popVariants,
  quickTransition,
  rise,
  standardTransition,
  travelTransition,
} from "@/shared/lib/motion";
import { AnswerBlock } from "@/shared/ui/lina/answer-block";
import { QuestionBubble } from "@/shared/ui/lina/question-bubble";
import { TextField } from "@/shared/ui/text-field";
import { formatSentAt } from "../../model/conversation";
import type { Conversation } from "../../model/use-conversation";
import { WelcomeIntro, WelcomeSuggestions } from "./chat-welcome";

/** Composer width (px) in the welcome state and docked under the thread. */
const WELCOME_WIDTH = 656;
const DOCKED_WIDTH = 880;

const leaving = { opacity: 0, scale: 0.97, transition: quickTransition };

/**
 * The home conversation. Welcome state: mascot, greeting, composer and suggestions centered.
 * After the first question the welcome content fades out, the composer travels down to the bottom
 * (and widens) and the thread appears above it.
 */
function ChatConversation({
  conversation,
  referenceDate,
}: {
  conversation: Conversation;
  /** Current reference date (ISO); questions are sent with it. */
  referenceDate: string;
}) {
  const { entries, waiting } = conversation;
  const send = (text: string) => conversation.send(text, referenceDate);
  const started = entries.length > 0;
  const threadRef = React.useRef<HTMLDivElement>(null);
  // `initial={false}` on AnimatePresence cascades to every descendant, so use it only when mounting
  // into an existing thread (no replayed entrance); an empty conversation plays the welcome entrance.
  const [startedAtMount] = React.useState(started);
  const presenceInitial = startedAtMount ? false : undefined;

  // The composer lives across the whole conversation, so its rise is replayed on every welcome cycle.
  const composerRise = useAnimationControls();
  React.useEffect(() => {
    if (started) return;
    const { initial, animate, transition } = rise(ENTRANCE_STEP * 3);
    composerRise.set(initial);
    void composerRise.start({ ...animate, transition });
  }, [started, composerRise]);

  // Keep the newest message in view; the thread grows from outside React (answer streaming later).
  React.useEffect(() => {
    const thread = threadRef.current;
    if (!thread || typeof thread.scrollTo !== "function") return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    thread.scrollTo({ top: thread.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, [entries]);

  return (
    <div
      className={
        started
          ? "relative flex min-h-0 w-full max-w-220 flex-1 flex-col"
          : "relative flex min-h-0 w-full max-w-220 flex-1 flex-col items-center justify-center overflow-y-auto"
      }
    >
      <AnimatePresence mode="popLayout" initial={presenceInitial}>
        {started ? (
          <motion.div
            key="thread"
            ref={threadRef}
            role="log"
            aria-label="Conversa com a Lina"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="min-h-0 w-full flex-1 overflow-y-auto px-1 pt-1 pb-3 md:pt-6"
          >
            <div className="flex flex-col gap-(--gap-messages)">
              {entries.map((entry, index) => (
                <React.Fragment key={entry.id}>
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...standardTransition, delay: 0.15 }}
                  >
                    <QuestionBubble time={formatSentAt(entry.question.sentAt)}>
                      {entry.question.text}
                    </QuestionBubble>
                  </motion.div>
                  <motion.div
                    variants={popVariants}
                    initial="hidden"
                    animate="visible"
                    style={popOrigin}
                    // The first answer pops together with the composer's trip to the bottom.
                    transition={{ ...popTransition, delay: index === 0 ? 0 : 0.45 }}
                  >
                    <AnswerBlock
                      status={entry.answer.status}
                      answeredFor={
                        entry.question.referenceDate === referenceDate
                          ? undefined
                          : entry.question.referenceDate
                      }
                    />
                  </motion.div>
                </React.Fragment>
              ))}
            </div>
          </motion.div>
        ) : (
          <WelcomeMotion key="intro">
            <WelcomeIntro />
          </WelcomeMotion>
        )}
      </AnimatePresence>

      <motion.div
        layout="position"
        transition={travelTransition}
        className={started ? "flex w-full justify-center" : "mt-8.5 flex w-full justify-center"}
      >
        <motion.div
          initial={false}
          animate={{ maxWidth: started ? DOCKED_WIDTH : WELCOME_WIDTH }}
          transition={travelTransition}
          className="w-full"
        >
          {/* Rises in with the welcome sequence; input stays usable while it fades. */}
          <motion.div initial={rise().initial} animate={composerRise}>
            <TextField
              disabled={waiting}
              onSubmit={send}
              className="w-full"
              placeholder={waiting ? "Pergunta em andamento..." : undefined}
            />
          </motion.div>
        </motion.div>
      </motion.div>

      <AnimatePresence mode="popLayout" initial={presenceInitial}>
        {started ? null : (
          <WelcomeMotion key="suggestions">
            <WelcomeSuggestions onSelect={send} />
          </WelcomeMotion>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Wrapper that fades and shrinks a welcome piece out when the first question is sent. */
function WelcomeMotion({ children }: { children: React.ReactNode }) {
  return (
    <motion.div exit={leaving} className="flex w-full justify-center">
      {children}
    </motion.div>
  );
}

export { ChatConversation };
