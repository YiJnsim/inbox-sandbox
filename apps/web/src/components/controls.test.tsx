import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import MultiSelect from "./MultiSelect";
import Slider from "./Slider";

function SliderHarness({ onChange }: { onChange?: (value: number) => void }) {
  const [value, setValue] = useState(100);
  return (
    <Slider
      label="追加预算额度"
      min={0}
      max={200}
      step={10}
      unit="万"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

function MultiSelectHarness() {
  const [value, setValue] = useState<string[]>([]);
  return (
    <MultiSelect
      label="附加条件"
      options={[
        { id: "bet", label: "加对赌目标" },
        { id: "split", label: "分两期投放" },
        { id: "review", label: "联合研发评审" }
      ]}
      value={value}
      onChange={setValue}
    />
  );
}

describe("S1.4 滑块与多选", () => {
  it("滑块拖动后数值实时更新，并带单位", () => {
    const onChange = vi.fn();
    render(<SliderHarness onChange={onChange} />);

    expect(screen.getByText("100万")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("slider", { name: "追加预算额度" }), { target: { value: "150" } });

    expect(onChange).toHaveBeenCalledWith(150);
    expect(screen.getByText("150万")).toBeInTheDocument();
  });

  it("多选可以同时勾选多个，再点一次取消", () => {
    render(<MultiSelectHarness />);

    const bet = screen.getByRole("checkbox", { name: "加对赌目标" });
    const split = screen.getByRole("checkbox", { name: "分两期投放" });

    fireEvent.click(bet);
    fireEvent.click(split);

    expect(bet).toBeChecked();
    expect(split).toBeChecked();

    fireEvent.click(bet);
    expect(bet).not.toBeChecked();
    expect(split).toBeChecked();
  });
});
