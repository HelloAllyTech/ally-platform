/** Words on the Chat courses page. Kept beside the page: it is the only screen that uses them. */
export const chatCoursesStrings = {
  title: "Chat courses",
  intro:
    "A chat course is the same course, told as a conversation. It is off for every organisation unless you turn it on here. Changes reach learners within 30 seconds.",
  loadFailed: "The chat course settings could not be loaded.",
  notAllowed: "Only an Ally platform admin can change who has chat courses.",
  retry: "Try again",
  saved: "Saved",
  saveFailed: "That change could not be saved. Nothing was changed.",
  master: {
    heading: "Chat courses everywhere",
    on: "On",
    off: "Off",
    help: "Off turns chat courses off for every organisation at once, whatever the list below says. Learners carry on in the step-by-step course with the same progress.",
    ariaLabel: "Chat courses everywhere",
  },
  organisations: {
    heading: "Organisations with chat courses",
    empty: "No organisation has chat courses yet. Add one below; it starts switched off.",
    onLabel: (name: string) => `Chat courses for ${name}`,
    on: "On",
    off: "Off",
    remove: "Remove",
    removeLabel: (name: string) => `Remove ${name}`,
    opensFirst: {
      label: "A course opens in",
      ariaLabel: (name: string) => `What a course opens in for ${name}`,
      classic: "The step-by-step course (chat is offered on the course page)",
      chat: "The chat",
    },
    courses: {
      label: "Courses",
      all: "Every course this organisation has",
      addLabel: (name: string) => `Limit ${name} to a course`,
      placeholder: "Limit to a course",
      removeLabel: (title: string) => `Stop limiting to ${title}`,
      unknown: "A course no longer assigned",
    },
    add: {
      label: "Add an organisation",
      placeholder: "Choose an organisation",
      button: "Add",
      none: "Every organisation is already on the list.",
    },
    unknown: "An organisation that no longer exists",
  },
};
