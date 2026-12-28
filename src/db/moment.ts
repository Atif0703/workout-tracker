let last = 0

/** A number that is higher on every call, to tell which of two looks at the database is newer. */
export const nextMoment = () => ++last
