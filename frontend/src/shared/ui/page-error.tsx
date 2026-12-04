import linaAlert from "../../../assets/lina-alerta.png";
import { RetryButton } from "./retry-button";

type PageErrorProps = {
  title: string;
  description?: string;
  onRetry: () => void;
};

function PageError({ title, description, onRetry }: PageErrorProps) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 px-4 py-8 text-center">
      <img
        src={linaAlert}
        alt=""
        width={1024}
        height={1536}
        className="h-auto w-32 max-w-full md:w-40"
      />
      <div>
        <p className="text-body font-semibold text-(--palette-error-700) dark:text-error">
          {title}
        </p>
        {description ? <p className="text-small text-muted-foreground">{description}</p> : null}
      </div>
      <RetryButton onClick={onRetry} />
    </div>
  );
}

export { PageError };
