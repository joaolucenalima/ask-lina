import { FileText } from "@phosphor-icons/react";
import { motion } from "motion/react";
import linaWaving from "../../../../../assets/lina-ola.png";
import { ENTRANCE_STEP, pressProps, rise } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";

const suggestions = [
  "Qual o prazo de resposta a reclamações?",
  "Que documentos preciso para o cadastro?",
  "Como contesto uma cobrança duplicada?",
];

/** Entrance timeline (s): greeting, intro, then the composer (in the parent), then suggestions. */
const GREETING_DELAY = ENTRANCE_STEP;
const INTRO_DELAY = ENTRANCE_STEP * 2;
const SUGGESTIONS_DELAY = ENTRANCE_STEP * 4;

/**
 * Mascot, greeting and intro line of an empty conversation. The greeting and intro rise in one
 * after the other; the mascot is static.
 */
function WelcomeIntro({ className, ...props }: Omit<React.ComponentProps<"div">, "children">) {
  return (
    <div className={cn("flex w-full max-w-164 flex-col items-center", className)} {...props}>
      {/* Not animated here: the image will carry its own animation. */}
      <img src={linaWaving} alt="" className="h-51 w-34 md:h-60 md:w-40" />
      <motion.h1
        {...rise(GREETING_DELAY)}
        className="mt-3 text-center text-[1.75rem] leading-tight font-bold text-foreground md:text-display"
      >
        Olá, eu sou a Lina
      </motion.h1>
      <motion.p
        {...rise(INTRO_DELAY)}
        className="mt-2 text-center text-body text-muted-foreground md:text-[1.125rem]"
      >
        Posso ajudar com dúvidas sobre os documentos.
      </motion.p>
    </div>
  );
}

/** Suggested questions; picking one sends it right away. */
function WelcomeSuggestions({
  className,
  onSelect,
  ...props
}: Omit<React.ComponentProps<"div">, "children" | "onSelect"> & {
  onSelect: (question: string) => void;
}) {
  return (
    <div className={cn("flex w-full max-w-164 flex-col", className)} {...props}>
      <section
        aria-labelledby="chat-suggestions-label"
        className="mt-8 flex flex-col items-center gap-2"
      >
        <motion.h2
          {...rise(SUGGESTIONS_DELAY, 8)}
          id="chat-suggestions-label"
          className="text-xs font-bold text-muted-foreground uppercase"
        >
          Exemplos de perguntas
        </motion.h2>
        <ul className="flex flex-wrap justify-center gap-2">
          {suggestions.map((suggestion, index) => (
            <motion.li
              key={suggestion}
              {...rise(SUGGESTIONS_DELAY + ENTRANCE_STEP * (index + 1), 8)}
            >
              <motion.div {...pressProps} className="inline-flex">
                <Button variant="glass" size="s" onClick={() => onSelect(suggestion)}>
                  <Icon icon={FileText} size="s" />
                  {suggestion}
                </Button>
              </motion.div>
            </motion.li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export { WelcomeIntro, WelcomeSuggestions };
