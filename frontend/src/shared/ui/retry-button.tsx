import { Button, type ButtonProps } from "./button";

type RetryButtonProps = Pick<ButtonProps, "onClick" | "loading">;

function RetryButton({ onClick, loading }: RetryButtonProps) {
  return (
    <Button
      variant="secondary"
      size="s"
      className="hover:bg-tint-hover"
      loading={loading}
      onClick={onClick}
    >
      Tentar de novo
    </Button>
  );
}

export { RetryButton };
