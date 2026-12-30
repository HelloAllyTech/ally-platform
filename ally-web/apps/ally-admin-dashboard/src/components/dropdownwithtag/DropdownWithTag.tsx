import { useEffect, useRef, useState } from "react";

import { createPortal } from "react-dom";

import { Button, Tag } from "@ally-ui-mono/design-system";
import { ArrowSolid, Close } from "@assets";
import { en } from "@constants";
import { useCreatePortal } from "@hooks";
import { dropdownWithTagProps, Option, UserRoles } from "@types";
import { formatCapitalizedEnum } from "@utils";

export const DropdownwithTag: React.FC<dropdownWithTagProps> = ({
  label,
  options,
  initialValue,
  onChange,
  placeholder,
  required = false,
  loading = false,
}) => {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(initialValue);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);

  const dropdownPosition = useCreatePortal(triggerRef, open, {
    matchTriggerWidth: true,
    dropdownHeight: 180,
  });

  //close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (dropdownRef.current?.contains(target) || portalRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleRole = (role: UserRoles | Option) => {
    if (!onChange) return;
    const roleName = "name" in role ? role.name : role.value;
    if (value.includes(roleName)) {
      setValue(value.filter(val => val !== roleName));
      onChange(value.filter(val => val !== roleName));
    } else {
      setValue([...value, roleName]);
      onChange([...value, roleName]);
    }
  };

  const handleClose = (e: React.MouseEvent, roleName: string) => {
    e.stopPropagation();

    const role = options.find(roles =>
      "name" in roles ? roles.name === roleName : roles.value === roleName,
    );
    if (role) toggleRole(role);
  };

  return (
    <>
      {initialValue.length > 0 && (
        <div className="flex flex-wrap gap-x-1 ds-type-body text-ds-ink">
          {en.userManagement.currentRoles}
          {initialValue.map((roleName, index) => (
            <span key={roleName} className="text-ds-ink-2">
              {formatCapitalizedEnum(roleName)}
              {index < initialValue.length - 1 ? ", " : ""}
            </span>
          ))}
        </div>
      )}

      <div className="w-full" ref={dropdownRef}>
        <label className="block text-ds-ink mb-2 ds-type-body-compact">
          {label} {required && <span className="text-ds-danger">*</span>}
        </label>
        <div className="relative" ref={triggerRef}>
          <div
            className="border border-ds-line-strong rounded-ds-control flex items-center gap-2 px-2 py-1 min-h-[40px] cursor-pointer"
            onClick={() => setOpen(!open)}
          >
            <div className="flex flex-1 min-w-0 flex-wrap items-center gap-1.5 py-0.5">
              {value.length > 0 ? (
                value.map(roleName => (
                  <Tag key={roleName}>
                    <span className="truncate">{formatCapitalizedEnum(roleName)}</span>
                    <Button
                      variant="ghost"
                      size="xs"
                      iconOnly
                      onClick={e => handleClose(e, roleName)}
                      aria-label={en.userManagement.removeRole(formatCapitalizedEnum(roleName))}
                      icon={<Close />}
                    />
                  </Tag>
                ))
              ) : (
                <span className="text-ds-muted ds-type-body">{placeholder}</span>
              )}
            </div>

            <div
              className={`flex-shrink-0 text-ds-muted transition-transform ${open ? "-rotate-90" : "rotate-90"}`}
            >
              <ArrowSolid />
            </div>
          </div>
        </div>
      </div>

      {open &&
        dropdownPosition &&
        createPortal(
          <div
            ref={portalRef}
            className="fixed bg-ds-surface border border-ds-line rounded-ds-control shadow-ds-float max-h-44 overflow-auto z-[9999] custom-scrollbar"
            style={{
              top: dropdownPosition.top,
              left: dropdownPosition.left,
              width: dropdownPosition.width,
            }}
          >
            {(loading || !options?.length) && (
              <div role="status" className="ds-type-body-compact px-3 py-2 text-ds-muted">
                {loading ? en.common.loading : en.common.noOptionsAvailable}
              </div>
            )}
            {options?.map(role => {
              const roleName = role.name || role.value;
              const isSelected = value.includes(roleName);

              return (
                <div
                  key={role.id || role.value}
                  className={`ds-type-body-compact px-3 py-2 cursor-pointer text-ds-ink ${isSelected ? "bg-ds-sunken" : ""}`}
                  onClick={() => toggleRole(role)}
                >
                  {formatCapitalizedEnum(roleName)}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
};
