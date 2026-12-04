import { FileText } from "@phosphor-icons/react";
import { WavingLina } from "./waving-lina";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";

const suggestions = [
  "Qual o prazo de resposta a reclamações?",
  "Que documentos preciso para o cadastro?",
  "Como contesto uma cobrança duplicada?",
];

function WelcomeIntro({
  className,
  animateGreeting = false,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  animateGreeting?: boolean;
}) {
  return (
    <div className={cn("flex w-full max-w-164 flex-col items-center", className)} {...props}>
      <WavingLina enabled={animateGreeting} />
      <h1 className="mt-3 text-center text-[1.75rem] leading-tight font-bold text-foreground md:text-display">
        Olá, eu sou a Lina
      </h1>
      <p className="mt-2 text-center text-body text-muted-foreground md:text-[1.125rem]">
        Posso ajudar com dúvidas sobre os documentos.
      </p>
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
        <h2
          id="chat-suggestions-label"
          className="text-xs font-bold text-muted-foreground uppercase"
        >
          Exemplos de perguntas
        </h2>
        <ul className="flex flex-wrap justify-center gap-2">
          {suggestions.map((suggestion) => (
            <li key={suggestion}>
              <Button variant="glass" size="s" onClick={() => onSelect(suggestion)}>
                <Icon icon={FileText} size="s" />
                {suggestion}
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export { WelcomeIntro, WelcomeSuggestions };
