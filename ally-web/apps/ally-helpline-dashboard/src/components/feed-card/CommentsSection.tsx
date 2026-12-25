import { FC } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { ArrowUp } from "@assets";

import CommentItem from "./CommentItem";
import { Comment } from "./types";

interface CommentsSectionProps {
  comments: Comment[];
  collapseComments?: () => void;
  handleShowMore?: () => void;
}

const CommentsSection: FC<CommentsSectionProps> = ({
  comments,
  collapseComments,
  handleShowMore,
}) => {
  if (comments.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="w-full h-[0.5px] bg-ds-line" />

      <div className="flex flex-col gap-4">
        {comments.map(comment => (
          <CommentItem key={comment.id} comment={comment} />
        ))}
      </div>

      {handleShowMore && (
        <div className="flex flex-row items-center px-[6px]">
          <Button variant="link" size="sm" onClick={handleShowMore}>
            Show more
          </Button>
        </div>
      )}

      {collapseComments && (
        <div className="flex justify-center">
          <Button
            variant="link"
            onClick={collapseComments}
            aria-label="Collapse comments"
            aria-expanded="true"
            icon={<ArrowUp aria-hidden="true" className="shrink-0" />}
          >
            Collapse
          </Button>
        </div>
      )}
    </div>
  );
};

export default CommentsSection;
