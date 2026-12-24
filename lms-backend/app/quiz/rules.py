DEFAULT_PASS_MARK = 60


def pass_mark(quiz) -> int:
    """The score, in percent, that passes this quiz. Teachers may leave it empty."""
    return quiz.passingScore if quiz.passingScore is not None else DEFAULT_PASS_MARK
