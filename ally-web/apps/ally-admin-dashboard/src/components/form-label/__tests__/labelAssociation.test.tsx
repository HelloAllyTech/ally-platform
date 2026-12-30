import { render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { Input } from "@ally-ui-mono/design-system";

import { InputField } from "../../input-field";
import { useLabelledControl } from "../useLabelledControl";
import { RubricsEditor } from "../../../pages/AgentTestCases/RubricsEditor";
import { BehaviourTextList } from "../../../pages/Competencies/BehaviourTextList";

const Wrapped = ({ children }: { children: React.ReactNode }) => {
  const { htmlFor, control } = useLabelledControl(children);
  return (
    <div>
      <label htmlFor={htmlFor}>Wrapped label</label>
      {control}
    </div>
  );
};

const Form = ({ multiline }: { multiline: boolean }) => {
  const formMethods = useForm();
  return (
    <InputField
      label="Description"
      id="description"
      multiline={multiline}
      isMandatory
      placeholder="What is the primary learning goal?"
      formMethods={formMethods}
    />
  );
};

describe("labels name their controls", () => {
  it("InputField: the Description textarea is found by its label", () => {
    render(<Form multiline />);
    const box = screen.getByLabelText(/Description/);
    expect(box.tagName).toBe("TEXTAREA");
    expect(box).toHaveAttribute("id", "description");
  });

  it("InputField: a single-line field is found by its label", () => {
    render(<Form multiline={false} />);
    expect(screen.getByLabelText(/Description/).tagName).toBe("INPUT");
  });

  it("useLabelledControl wires a control that has no id", () => {
    render(
      <Wrapped>
        <Input />
      </Wrapped>,
    );
    expect(screen.getByLabelText("Wrapped label")).toBeInTheDocument();
  });

  it("useLabelledControl keeps a control's own id", () => {
    render(
      <Wrapped>
        <Input id="mine" />
      </Wrapped>,
    );
    expect(screen.getByLabelText("Wrapped label")).toHaveAttribute("id", "mine");
  });

  it("RubricsEditor: each row's criteria and scoring boxes have labels", () => {
    render(
      <RubricsEditor rubrics={[{ criteria: "a", scoringInstructions: "b" }]} onChange={vi.fn()} />,
    );
    expect(screen.getByLabelText("Criteria")).toHaveValue("a");
    expect(screen.getByLabelText("Scoring instructions")).toHaveValue("b");
  });

  it("BehaviourTextList: each row is named", () => {
    render(<BehaviourTextList label="Helpful behaviours" values={["x", "y"]} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Helpful behaviours 2")).toHaveValue("y");
  });
});
