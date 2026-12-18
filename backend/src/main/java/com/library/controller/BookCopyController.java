package com.library.controller;

import com.library.dto.BookCopyDto;
import com.library.entity.BookCopy.CopyStatus;
import com.library.service.BookCopyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/book-copies")
public class BookCopyController {

    private final BookCopyService bookCopyService;

    public BookCopyController(BookCopyService bookCopyService) {
        this.bookCopyService = bookCopyService;
    }

    @GetMapping
    public List<BookCopyDto> getAll(@RequestParam(required = false) CopyStatus status,
                                    @RequestParam(required = false) Long bookId) {
        return bookCopyService.getAll(status, bookId);
    }

    @GetMapping("/{id}")
    public BookCopyDto getById(@PathVariable Long id) {
        return bookCopyService.getById(id);
    }

    @PostMapping
    public ResponseEntity<BookCopyDto> create(@Valid @RequestBody BookCopyDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(bookCopyService.create(dto));
    }

    @PutMapping("/{id}")
    public BookCopyDto update(@PathVariable Long id, @Valid @RequestBody BookCopyDto dto) {
        return bookCopyService.update(id, dto);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        bookCopyService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
