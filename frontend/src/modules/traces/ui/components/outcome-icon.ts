import {
  CheckCircle,
  FileText,
  Warning,
  WarningCircle,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import type { Outcome } from "../../model/traces";

const OutcomeIcon: Record<Outcome["id"], PhosphorIcon> = {
  answered: CheckCircle,
  kept: FileText,
  escalated: Warning,
  error: WarningCircle,
};

export { OutcomeIcon };
