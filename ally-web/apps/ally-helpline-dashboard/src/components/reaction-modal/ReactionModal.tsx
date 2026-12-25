import { FC } from "react";

import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button, RowButton, Spinner } from "@ally-ui-mono/design-system";
import { ComposedModal, InfiniteScroll, ModalBody } from "@ally-ui-mono/ui-shared";
import { ArrowDownFilled } from "@assets";
import { NativeEmoji } from "@components";
import { useReactionModal } from "@hooks";

interface ReactionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  reviewId: string;
  isScribeReview?: boolean;
}

const ReactionsModal: FC<ReactionsModalProps> = ({ isOpen, onClose, reviewId, isScribeReview }) => {
  const { t } = useTranslation();
  const {
    activeTab,
    showMoreEmojis,
    totalCount,
    visibleReactions,
    hiddenReactions,
    userReactions,
    isLoading,
    loadMore,
    handleTabChange,
    handleToggleMoreEmojis,
    handleSelectHiddenReaction,
    resetState,
  } = useReactionModal({ reviewId, isOpen, isScribeReview });

  const handleClose = () => {
    resetState();
    onClose?.();
  };

  const renderTabButton = ({
    tabId,
    label,
    isActive,
    onClick,
  }: {
    tabId: string;
    label: string;
    isActive: boolean;
    onClick: () => void;
  }) => (
    <div key={tabId} className="min-w-[60px]">
      <Button variant="ghost" size="lg" onClick={onClick}>
        <span className={`ds-type-body-compact ${isActive ? "text-ds-accent" : "text-ds-ink"}`}>
          {label}
        </span>
        {isActive && (
          <span
            aria-hidden
            className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t-ds-sm bg-ds-accent"
          />
        )}
      </Button>
    </div>
  );

  const renderEmojiTab = (reactionCode: string, count: number, isActive: boolean) => (
    <div key={reactionCode} className="min-w-[60px]">
      <Button variant="ghost" size="lg" onClick={() => handleTabChange(reactionCode)}>
        <span className="flex items-center gap-1 rounded-ds-full border-[0.5px] border-border bg-white p-1">
          <NativeEmoji unified={reactionCode} size={14} />
        </span>
        <span className={`ds-type-body-compact ${isActive ? "text-ds-accent" : "text-ds-ink"}`}>
          {count}
        </span>
        {isActive && (
          <span
            aria-hidden
            className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t-ds-sm bg-ds-accent"
          />
        )}
      </Button>
    </div>
  );

  const renderContent = () => {
    if (isLoading && userReactions.length === 0) {
      return (
        <div className="flex items-center justify-center h-[300px]">
          <Spinner label="Loading reactions" size="lg" />
        </div>
      );
    }

    if (userReactions.length === 0) {
      return (
        <div className="flex items-center justify-center h-[300px] text-typography-500">
          {t("review.reactionsModal.noReactionsYet")}
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3 h-[300px] overflow-y-auto custom-scrollbar">
        <InfiniteScroll onInfiniteScroll={loadMore} isLoading={isLoading}>
          {userReactions.map((userReaction, index) => (
            <div key={`${userReaction.id}-${index}`} className="flex items-center gap-2.5 w-full">
              <div className="relative flex-shrink-0">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center overflow-hidden ${!userReaction.createdBy.profileImage ? "border border-border-light" : ""}`}
                >
                  {userReaction.createdBy.profileImage ? (
                    <img
                      src={userReaction.createdBy.profileImage}
                      alt={userReaction.createdBy.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="font-primary leading-[1.67] text-typography-800">
                      {userReaction.createdBy.name?.charAt(0).toUpperCase() ?? ""}
                    </div>
                  )}
                </div>
                <div className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center p-[3px] pt-[4px] rounded-full bg-white border-[0.35px] border-border">
                  <NativeEmoji unified={userReaction.reaction} size={10} />
                </div>
              </div>
              <span className="ds-type-body text-ds-ink flex-1 truncate">
                {userReaction.createdBy.name}
              </span>
            </div>
          ))}
        </InfiniteScroll>
        {isLoading && (
          <div className="flex items-center justify-center py-2">
            <Spinner label="Loading more reactions" size="sm" />
          </div>
        )}
      </div>
    );
  };

  return (
    <ComposedModal open={isOpen} onClose={handleClose} size="sm">
      <ModalBody className="p-0">
        <div className="w-[400px] max-w-[calc(100vw-32px)] flex flex-col gap-2 p-4 bg-white relative">
          <div className="absolute top-3 right-3">
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={t("common.close")}
              onClick={handleClose}
              icon={<X className="w-5 h-5 text-ds-ink-2" />}
            />
          </div>

          <div className="ds-type-label text-ds-ink pr-8">{t("review.reactionsModal.title")}</div>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col">
              <div className="flex">
                {renderTabButton({
                  tabId: "all",
                  label: t("review.reactionsModal.all", { count: totalCount }),
                  isActive: activeTab === "all",
                  onClick: () => handleTabChange("all"),
                })}

                {visibleReactions.map(([code, count]) =>
                  renderEmojiTab(code, count, activeTab === code),
                )}

                {hiddenReactions.length > 0 && (
                  <div className="relative">
                    <Button variant="ghost" size="lg" onClick={handleToggleMoreEmojis}>
                      {t("review.reactionsModal.more")}
                      <span className="flex h-4 w-4 items-center justify-center text-ds-muted">
                        <ArrowDownFilled />
                      </span>
                    </Button>

                    {showMoreEmojis && (
                      <div className="absolute top-full left-0 z-10 bg-white border border-border rounded-ds-card shadow-ds-float py-2 min-w-[120px]">
                        {hiddenReactions.map(([code, count]) => (
                          <RowButton key={code} onClick={() => handleSelectHiddenReaction(code)}>
                            <span className="flex items-center gap-1 py-0.5 px-1 rounded-ds-full bg-white border-[0.5px] border-border">
                              <NativeEmoji unified={code} size={16} />
                            </span>
                            <span className="ds-type-body-compact text-ds-ink">{count}</span>
                          </RowButton>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="w-full h-[1px] bg-border-light" />
            </div>

            {renderContent()}
          </div>
        </div>
      </ModalBody>
    </ComposedModal>
  );
};

export default ReactionsModal;
