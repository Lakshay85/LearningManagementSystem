import { useEffect, useState } from "react";
import { Loader2, Star } from "lucide-react";
import reviewApi from "../../../utils/reviewApi";

const STAR_LABELS = ["Poor", "Fair", "Good", "Very good", "Excellent"];

const Stars = ({ rating }) => (
  <span role="img" aria-label={`${rating} out of 5 stars`} className="inline-flex gap-0.5">
    {[1, 2, 3, 4, 5].map((star) => (
      <Star
        key={star}
        className={`w-4 h-4 ${star <= Math.round(rating) ? "text-amber-500 fill-current" : "text-gray-300"}`}
      />
    ))}
  </span>
);

const ReviewForm = ({ courseId, mine, onSaved }) => {
  const [rating, setRating] = useState(mine?.rating || 0);
  const [comment, setComment] = useState(mine?.comment || "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const run = async (request, done) => {
    try {
      setBusy(true);
      setMessage(null);
      onSaved(await request());
      setMessage({ text: done });
    } catch (err) {
      setMessage({ text: err?.message || "Your review could not be saved.", isError: true });
    } finally {
      setBusy(false);
    }
  };

  const save = (event) => {
    event.preventDefault();
    run(() => reviewApi.save(courseId, { rating, comment }), "Your review is saved.");
  };

  const remove = () =>
    run(async () => {
      const result = await reviewApi.remove(courseId);
      setRating(0);
      setComment("");
      return result;
    }, "Your review is deleted.");

  return (
    <form onSubmit={save} className="p-5 rounded-2xl bg-gray-50 mb-6">
      <fieldset>
        <legend className="text-sm font-semibold text-gray-900 mb-2">{mine ? "Your review" : "Rate this course"}</legend>
        <div className="flex items-center gap-1">
          {STAR_LABELS.map((label, index) => {
            const value = index + 1;
            return (
              <label key={value} className="cursor-pointer rounded focus-within:ring-2 focus-within:ring-indigo-500">
                <input
                  type="radio"
                  name="rating"
                  value={value}
                  checked={rating === value}
                  onChange={() => setRating(value)}
                  className="sr-only"
                />
                <Star className={`w-8 h-8 ${value <= rating ? "text-amber-500 fill-current" : "text-gray-300 hover:text-amber-300"}`} />
                <span className="sr-only">{`${value} ${value === 1 ? "star" : "stars"}, ${label}`}</span>
              </label>
            );
          })}
          <span className="ml-2 text-sm text-gray-600" aria-hidden="true">{STAR_LABELS[rating - 1]}</span>
        </div>
      </fieldset>
      <label htmlFor="review-comment" className="block text-sm font-medium text-gray-700 mt-4 mb-1">
        What should other students know? (optional)
      </label>
      <textarea
        id="review-comment"
        rows={3}
        maxLength={2000}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
      />
      <div className="flex items-center gap-3 mt-3">
        <button
          type="submit"
          disabled={busy || rating === 0}
          className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
        >
          {mine ? "Update review" : "Post review"}
        </button>
        {mine && (
          <button type="button" onClick={remove} disabled={busy} className="px-3 py-2 text-sm font-medium text-red-700 hover:underline">
            Delete
          </button>
        )}
        {message && (
          <span role="status" className={`text-sm ${message.isError ? "text-red-700" : "text-emerald-700"}`}>
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
};

/** Rating summary and reviews. With canReview, the student can add, change or delete their own. */
const CourseReviews = ({ courseId, canReview = false }) => {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");

  useEffect(() => {
    reviewApi
      .list(courseId)
      .then(setData)
      .catch((err) => setError(err?.message || "The reviews could not be loaded."));
  }, [courseId]);

  const loadMore = async () => {
    try {
      const next = await reviewApi.list(courseId, page + 1);
      setData({ ...next, reviews: [...data.reviews, ...next.reviews] });
      setPage(page + 1);
    } catch (err) {
      setError(err?.message || "More reviews could not be loaded.");
    }
  };

  if (error && !data) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!data) return <Loader2 aria-label="Loading reviews" className="w-6 h-6 text-indigo-600 animate-spin mx-auto my-6" />;

  return (
    <div>
      {canReview && (
        <ReviewForm
          courseId={courseId}
          mine={data.mine}
          onSaved={(result) => {
            setData(result);
            setPage(1);
          }}
        />
      )}

      {data.total === 0 ? (
        <p className="text-sm text-gray-500">No reviews yet.</p>
      ) : (
        <>
          <div className="flex items-center gap-8 mb-6">
            <div className="text-center shrink-0">
              <p className="text-4xl font-bold text-gray-900">{data.average.toFixed(1)}</p>
              <Stars rating={data.average} />
              <p className="text-xs text-gray-500 mt-1">
                {data.total} {data.total === 1 ? "review" : "reviews"}
              </p>
            </div>
            <ul className="flex-1 space-y-1.5">
              {[5, 4, 3, 2, 1].map((stars) => (
                <li key={stars} className="flex items-center gap-3 text-xs text-gray-600">
                  <span className="w-12 shrink-0">{stars} {stars === 1 ? "star" : "stars"}</span>
                  <span className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                    <span
                      className="block h-full rounded-full bg-amber-500"
                      style={{ width: `${(data.counts[stars] / data.total) * 100}%` }}
                    />
                  </span>
                  <span className="w-6 text-right">{data.counts[stars]}</span>
                </li>
              ))}
            </ul>
          </div>
          <ul className="divide-y divide-gray-100">
            {data.reviews.map((review) => (
              <li key={review.id} className="py-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm font-semibold text-gray-900">{review.author}</span>
                  <span className="text-xs text-gray-500">{new Date(review.updatedAt).toLocaleDateString()}</span>
                </div>
                <Stars rating={review.rating} />
                {review.comment && <p className="text-sm text-gray-700 mt-1 whitespace-pre-wrap break-words">{review.comment}</p>}
              </li>
            ))}
          </ul>
          {data.hasMore && (
            <button onClick={loadMore} className="mt-2 text-sm font-semibold text-indigo-600 hover:text-indigo-800">
              Show more reviews
            </button>
          )}
          {error && <p role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
        </>
      )}
    </div>
  );
};

export default CourseReviews;
