import { useEffect, useRef } from 'react';

// Informational dialog for the not-yet-built booking flow. Uses the native <dialog> element, which
// gives a focus trap, Escape-to-close and focus restoration with no extra code or dependency.
export default function BookingDialog({ open, onClose, concertTitle }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="booking-dialog-title"
      aria-describedby="booking-dialog-text"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose(); // click on the backdrop
      }}
    >
      <h2 id="booking-dialog-title">Booking is coming soon</h2>
      <p id="booking-dialog-text">
        Seat selection and booking will be available in an upcoming release.
        {concertTitle ? ` You can keep exploring ${concertTitle} and other concerts in the meantime.` : ''}
      </p>
      <div className="dialog__actions">
        <button type="button" className="button button--primary" onClick={onClose} autoFocus>
          Got it
        </button>
      </div>
    </dialog>
  );
}
