import { ReactNode } from "react";

export interface triggerWarning {
  id: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SimulationDetailsModalProps {
  isOpen: boolean;
  showActionButtons?: boolean;
  title: string;
  description: string;
  coverImageUrl?: string;
  coverVideoUrl?: string;
  headerTitle?: string;
  headerSubtitle?: string;
  scenarioLabel?: string;
  primaryButtonText?: string;
  secondaryButtonText?: string;
  onPrimaryClick?: () => void;
  onSecondaryClick?: () => void;
  onClickOutside?: () => void;
  isPrimaryLoading?: boolean;
  primaryButtonClassName?: string;
  secondaryButtonClassName?: string;
  containerClassName?: string;
  headerClassName?: string;
  contentClassName?: string;
  imageContainerClassName?: string;
  triggerWarnings?: triggerWarning[];
  triggerWarningsLabel?: string;
  renderCustomImage?: (props: { src?: string; alt: string; className?: string }) => ReactNode;
  renderAdditionalContent?: () => ReactNode;
}
