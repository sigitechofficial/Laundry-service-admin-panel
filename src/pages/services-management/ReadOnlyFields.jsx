/**
 * Disables every native control inside (inputs, checkboxes, buttons, dropdown
 * triggers) without changing the layout. Used for "View" popups and staff
 * accounts that may only read.
 */
export default function ReadOnlyFields({ disabled, children }) {
  return (
    <fieldset disabled={disabled} style={{ display: "contents" }}>
      {children}
    </fieldset>
  );
}
