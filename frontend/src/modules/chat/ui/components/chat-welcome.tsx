import { FileText } from "@phosphor-icons/react";
import linaWaving from "../../../../../assets/lina-ola.png";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";
import { TextField } from "@/shared/ui/text-field";

const suggestions = [
  "Qual o prazo de resposta a reclamações?",
  "Que documentos preciso para o cadastro?",
  "Como contesto uma cobrança duplicada?",
];

/**
 * Empty state of a conversation: mascot, greeting, composer and suggested questions. Visual only
 * for now: nothing is sent.
 */
function ChatWelcome() {
  return (
    <div className="flex w-full max-w-164 flex-col items-center md:my-auto">
      <img src={linaWaving} alt="" className="h-51 w-34 md:h-60 md:w-40" />
      <h1 className="mt-3 text-center text-[1.75rem] leading-tight font-bold text-foreground md:text-display">
        Olá, eu sou a Lina
      </h1>
      <p className="mt-2 text-center text-body text-muted-foreground md:text-[1.125rem]">
        Posso ajudar com dúvidas sobre os documentos.
      </p>
      <TextField className="mt-8.5 w-full" />
      <section
        aria-labelledby="chat-suggestions-label"
        className="mt-3 flex flex-col items-center gap-2"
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
              <Button variant="glass" size="s">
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

export { ChatWelcome };
