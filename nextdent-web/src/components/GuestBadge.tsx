/** Marks a booking for someone who has no patient record yet. */
export default function GuestBadge() {
  return (
    <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
      Unregistered
    </span>
  );
}
