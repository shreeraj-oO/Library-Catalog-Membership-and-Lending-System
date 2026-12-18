package com.library.repository;

import com.library.entity.BookCopy;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface BookCopyRepository extends JpaRepository<BookCopy, Long> {
    boolean existsByAccessionNumber(String accessionNumber);
    boolean existsByAccessionNumberAndCopyIdNot(String accessionNumber, Long copyId);
    List<BookCopy> findByBookBookId(Long bookId);
    List<BookCopy> findByCopyStatus(BookCopy.CopyStatus copyStatus);
    List<BookCopy> findByBookBookIdAndCopyStatus(Long bookId, BookCopy.CopyStatus copyStatus);
}
