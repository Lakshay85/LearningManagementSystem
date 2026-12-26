import React, { useState, useEffect, useRef, Children, isValidElement } from "react";
import { ChevronDown, Check } from "lucide-react";

/**
 * CustomSelect Component
 * Replaces native <select> with a modern, fully-styled dropdown popup.
 *
 * Supports both:
 * 1. <CustomSelect options={[{ value: 'a', label: 'Option A' }]} value={val} onChange={handleChange} />
 * 2. <CustomSelect value={val} onChange={handleChange}>
 *      <option value="a">Option A</option>
 *    </CustomSelect>
 */
const CustomSelect = ({
  name,
  value,
  onChange,
  options: propOptions,
  children,
  placeholder,
  className = "",
  disabled = false,
  id,
  required = false,
  icon: Icon,
  size = "md", // "sm" | "md" | "lg"
  menuClassName = "",
  ...props
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef(null);

  // Normalize options from props or child <option> tags
  const options = React.useMemo(() => {
    if (propOptions && Array.isArray(propOptions)) {
      return propOptions;
    }
    if (children) {
      return Children.toArray(children)
        .map((child) => {
          if (isValidElement(child) && (child.type === "option" || child.props?.value !== undefined)) {
            return {
              value: child.props.value !== undefined ? child.props.value : "",
              label: child.props.children || child.props.label || String(child.props.value),
              disabled: child.props.disabled,
            };
          }
          return null;
        })
        .filter(Boolean);
    }
    return [];
  }, [propOptions, children]);

  // Find currently selected option
  const selectedOption = options.find(
    (opt) => String(opt.value) === String(value)
  );

  const displayLabel = selectedOption
    ? selectedOption.label
    : placeholder || (options.length > 0 ? options[0].label : "Select...");

  // Handle outside clicks to close dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Toggle dropdown and determine direction
  const openMenu = () => {
    if (disabled) return;
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 260 && rect.top > 260);
    }
    setIsOpen(true);
  };

  const toggleOpen = () => {
    if (disabled) return;
    if (!isOpen) {
      openMenu();
    } else {
      setIsOpen(false);
    }
  };

  // Keyboard navigation
  const handleKeyDown = (e) => {
    if (disabled) return;

    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleOpen();
    } else if (e.key === "Escape") {
      setIsOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
      } else {
        const currentIndex = options.findIndex(
          (opt) => String(opt.value) === String(value)
        );
        const nextIndex = Math.min(currentIndex + 1, options.length - 1);
        if (options[nextIndex]) {
          handleSelect(options[nextIndex].value);
        }
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
      } else {
        const currentIndex = options.findIndex(
          (opt) => String(opt.value) === String(value)
        );
        const prevIndex = Math.max(currentIndex - 1, 0);
        if (options[prevIndex]) {
          handleSelect(options[prevIndex].value);
        }
      }
    }
  };

  const handleSelect = (optionValue) => {
    if (disabled) return;
    setIsOpen(false);

    if (onChange) {
      // Simulate synthetic change event for compatibility with standard form handlers
      onChange({
        target: {
          name: name || id || "",
          value: optionValue,
        },
      });
    }
  };

  // The look is the same everywhere; a page only decides how wide the field is
  const width = className.split(/\s+/).filter((name) => /^(\w+:)?(w-|min-w-|max-w-|flex-)/.test(name)).join(" ") || "w-full";
  const { "aria-label": label, ...rest } = props;

  return (
    <div ref={containerRef} className={`relative inline-block text-left ${width} ${isOpen ? "z-40" : ""}`} {...rest}>
      <input type="hidden" name={name} value={value ?? ""} required={required} />
      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={toggleOpen}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={label ? `${label}: ${typeof displayLabel === "string" ? displayLabel : ""}` : undefined}
        className={`input flex! items-center justify-between gap-2 text-left ${size === "sm" ? "min-h-8! py-1! text-[0.8125rem]!" : ""} ${isOpen ? "border-brand-500!" : ""}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {Icon && <Icon className="w-4 h-4 shrink-0 text-slate-500" aria-hidden="true" />}
          <span className="truncate">{displayLabel}</span>
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {isOpen && (
        <div role="listbox" className={`absolute left-0 z-50 min-w-full w-max max-w-xs p-1 max-h-64 overflow-y-auto card shadow-lg animate-enter ${openUpward ? "bottom-full mb-1.5" : "top-full mt-1.5"} ${menuClassName}`}>
          {options.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">Nothing to choose</p>}
          {options.map((opt) => {
            const isSelected = String(opt.value) === String(value);
            return (
              <div
                key={String(opt.value)}
                role="option"
                aria-selected={isSelected}
                aria-disabled={opt.disabled ? "true" : undefined}
                onClick={() => !opt.disabled && handleSelect(opt.value)}
                className={`flex items-center justify-between gap-3 min-h-9 px-2.5 py-1.5 rounded-lg text-sm ${opt.disabled ? "text-slate-400 cursor-not-allowed" : `cursor-pointer hover:bg-slate-100 ${isSelected ? "font-medium text-slate-900" : "text-slate-700"}`}`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-4 h-4 shrink-0 text-brand-600" aria-hidden="true" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CustomSelect;
